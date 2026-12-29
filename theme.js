(function () {
    const STORAGE_KEY = 'blog-theme';
    const DEFAULT_THEME = 'dark';

    function getStoredTheme() {
        try {
            const saved = localStorage.getItem(STORAGE_KEY);
            if (saved === 'light' || saved === 'dark') return saved;
        } catch (e) {
            // 忽略隐私模式或本地文件存储限制
        }
        return DEFAULT_THEME;
    }

    function getCurrentTheme() {
        const attr = document.documentElement.getAttribute('data-theme');
        return attr === 'light' ? 'light' : 'dark';
    }

    function syncSwitchUI(theme) {
        const isLight = theme === 'light';
        document.querySelectorAll('.theme-switch').forEach((btn) => {
            btn.setAttribute('aria-checked', String(isLight));
            btn.setAttribute('data-state', theme);
            const label = isLight ? '切换为黑夜模式' : '切换为白天模式';
            btn.setAttribute('aria-label', label);
            btn.setAttribute('title', label);
        });
    }

    function applyTheme(theme, options) {
        const opts = options || {};
        const nextTheme = theme === 'light' ? 'light' : 'dark';
        const root = document.documentElement;

        if (opts.animate) {
            root.classList.add('theme-transitioning');
            window.clearTimeout(applyTheme._timer);
            applyTheme._timer = window.setTimeout(() => {
                root.classList.remove('theme-transitioning');
            }, 360);
        }

        root.setAttribute('data-theme', nextTheme);
        syncSwitchUI(nextTheme);

        if (opts.persist !== false) {
            try {
                localStorage.setItem(STORAGE_KEY, nextTheme);
            } catch (e) {
                // 忽略存储异常
            }
        }

        window.dispatchEvent(new CustomEvent('themechange', { detail: { theme: nextTheme } }));
    }

    function toggleTheme() {
        const nextTheme = getCurrentTheme() === 'dark' ? 'light' : 'dark';
        applyTheme(nextTheme, { animate: true, persist: true });
    }

    function bindThemeSwitches() {
        const initialTheme = getStoredTheme();
        applyTheme(initialTheme, { animate: false, persist: false });

        document.querySelectorAll('.theme-switch').forEach((btn) => {
            if (btn.dataset.themeBound === 'true') return;
            btn.dataset.themeBound = 'true';
            btn.addEventListener('click', toggleTheme);
        });
    }

    // 跨标签页同步主题状态
    window.addEventListener('storage', (e) => {
        if (e.key === STORAGE_KEY && (e.newValue === 'light' || e.newValue === 'dark')) {
            applyTheme(e.newValue, { animate: true, persist: false });
        }
    });

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindThemeSwitches);
    } else {
        bindThemeSwitches();
    }

    window.BlogTheme = {
        get: getCurrentTheme,
        set: (theme) => applyTheme(theme, { animate: true, persist: true }),
        toggle: toggleTheme
    };
})();
