package main

import (
	"bytes"
	"context"
	"embed"
	"flag"
	"fmt"
	"image"
	"image/jpeg"
	"image/png"
	"io/fs"
	"log"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"os/exec"
	"path"
	"strings"
	"sync"
	"time"

	"tailscale.com/tsnet"
)

//go:embed web/index.html
var webFS embed.FS

var (
	devMode    = flag.Bool("dev", false, "run plain HTTP locally, without Tailscale (for testing)")
	listen     = flag.String("listen", ":443", "listen address inside Tailscale (or local dev)")
	hostname   = flag.String("hostname", "aurora-6se", "Tailscale machine name")
	stateDir   = flag.String("state", "/data/local/tmp/tv-remote/tsnet", "tsnet state directory")
	authKey    = flag.String("authkey", "", "Tailscale auth key (or TS_AUTHKEY env)")
	tvAddr     = flag.String("tv", "http://127.0.0.1:9978", "TVRemoteIME base URL")
	screenAddr = flag.String("screen", "http://127.0.0.1:8080", "ScreenStream base URL")
)

var (
	screenMu     sync.Mutex
	lastScreen   []byte
	lastScreenAt time.Time
)

func main() {
	flag.Parse()
	log.SetFlags(log.LstdFlags | log.Lmicroseconds)

	mux := http.NewServeMux()
	mux.HandleFunc("/api/healthz", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Access-Control-Allow-Origin", "*")
		fmt.Fprint(w, `{"ok":true,"gateway":"tv-remote-gateway","box":"Tencent Aurora 6SE","tailscale":true,"https":true}`)
	})
	mux.HandleFunc("/api/screen/stream.jpeg", handleScreenJPEG)
	mux.Handle("/api/tv/", newProxy(*tvAddr, "/api/tv"))
	mux.Handle("/api/screen/", newProxy(*screenAddr, "/api/screen"))
	mux.HandleFunc("/", serveIndex)

	handler := cors(mux)

	if *devMode {
		addr := *listen
		if strings.HasPrefix(addr, ":") {
			addr = "127.0.0.1" + addr
		}
		log.Printf("DEV mode: http://%s/", addr)
		log.Fatal(http.ListenAndServe(addr, handler))
		return
	}

	key := *authKey
	if key == "" {
		key = os.Getenv("TS_AUTHKEY")
	}
	if err := os.MkdirAll(*stateDir, 0700); err != nil {
		log.Fatalf("state dir: %v", err)
	}

	srv := &tsnet.Server{
		Hostname: *hostname,
		Dir:      *stateDir,
		AuthKey:  key,
		Logf:     log.Printf,
	}
	defer srv.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	st, err := srv.Up(ctx)
	if err != nil {
		log.Fatalf("tailscale up: %v", err)
	}
	if st != nil && st.Self != nil {
		log.Printf("tailscale DNS name: %s", st.Self.DNSName)
		log.Printf("open: https://%s/", strings.TrimSuffix(st.Self.DNSName, "."))
	}

	ln, err := srv.ListenTLS("tcp", *listen)
	if err != nil {
		log.Fatalf("ListenTLS: %v (enable HTTPS Certificates in the Tailscale admin console)", err)
	}
	log.Printf("serving HTTPS on %s", *listen)
	log.Fatal(http.Serve(ln, handler))
}

func handleScreenJPEG(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	screenMu.Lock()
	defer screenMu.Unlock()

	// Multiple family members may open the page at the same time. A 700ms
	// cache avoids running screencap more than once per frame and keeps the
	// 1GB box from being overloaded.
	if len(lastScreen) > 0 && time.Since(lastScreenAt) < 700*time.Millisecond {
		writeJPEG(w, lastScreen)
		return
	}

	out, err := exec.Command("/system/bin/screencap", "-p").Output()
	if err != nil {
		log.Printf("screencap: %v", err)
		http.Error(w, "screen capture failed", http.StatusBadGateway)
		return
	}
	src, err := png.Decode(bytes.NewReader(out))
	if err != nil {
		log.Printf("screencap png: %v", err)
		http.Error(w, "screen decode failed", http.StatusBadGateway)
		return
	}

	const targetWidth = 1280
	b := src.Bounds()
	dst := src
	if b.Dx() > targetWidth {
		h := b.Dy() * targetWidth / b.Dx()
		small := image.NewRGBA(image.Rect(0, 0, targetWidth, h))
		for y := 0; y < h; y++ {
			sy := b.Min.Y + y*b.Dy()/h
			for x := 0; x < targetWidth; x++ {
				sx := b.Min.X + x*b.Dx()/targetWidth
				small.Set(x, y, src.At(sx, sy))
			}
		}
		dst = small
	}

	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, dst, &jpeg.Options{Quality: 72}); err != nil {
		log.Printf("jpeg encode: %v", err)
		http.Error(w, "screen encode failed", http.StatusInternalServerError)
		return
	}
	lastScreen = buf.Bytes()
	lastScreenAt = time.Now()
	writeJPEG(w, lastScreen)
}

func writeJPEG(w http.ResponseWriter, data []byte) {
	w.Header().Set("Content-Type", "image/jpeg")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Content-Length", fmt.Sprint(len(data)))
	w.Write(data)
}

func cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		w.Header().Set("Access-Control-Max-Age", "86400")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func serveIndex(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/" && r.URL.Path != "/index.html" {
		http.NotFound(w, r)
		return
	}
	b, err := fs.ReadFile(webFS, "web/index.html")
	if err != nil {
		http.Error(w, "page missing", 500)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Write(b)
}

func newProxy(target, prefix string) http.Handler {
	u, err := url.Parse(target)
	if err != nil {
		log.Fatalf("bad target %q: %v", target, err)
	}
	p := httputil.NewSingleHostReverseProxy(u)
	p.FlushInterval = -1
	orig := p.Director
	p.Director = func(r *http.Request) {
		orig(r)
		trimmed := strings.TrimPrefix(r.URL.Path, prefix)
		if trimmed == "" {
			trimmed = "/"
		}
		r.URL.Path = path.Clean(trimmed)
		if strings.HasSuffix(trimmed, "/") && !strings.HasSuffix(r.URL.Path, "/") {
			r.URL.Path += "/"
		}
		r.Host = u.Host
	}
	p.ErrorHandler = func(w http.ResponseWriter, r *http.Request, err error) {
		log.Printf("proxy %s: %v", r.URL.Path, err)
		http.Error(w, "box service unavailable: "+err.Error(), http.StatusBadGateway)
	}
	return p
}
