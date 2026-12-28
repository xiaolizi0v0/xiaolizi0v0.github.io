// 数据配置文件 - 工具和笔记配置
const dataConfig = {
 //工具
  tools: [
    {
      id: "15",
      title: "漫画阅读存储时间胶囊",
      icon: "fas fa-book-open",
      description: "漫客风格书架：一键导入漫画抓取JSON（如龙族III），支持条漫长卷轴与双页翻页模式、多维题材筛选、阅读进度记忆与GitHub云端同步",
      file: "ComicTimeCapsule.html",
      category: "other",
      date: "2026-10-17",
      cover: "https://images.unsplash.com/photo-1607604276583-eef5d076aa5f?ixlib=rb-1.2.1&auto=format&fit=crop&w=600&q=80"
    },
    {
      id: "14",
      title: "Lingo 雅思轻学",
      icon: "fas fa-language",
      description: "手机电脑双端雅思备考应用：刷一刷（AI剧情短视频与结尾考词精讲）、看一看（20大外刊分级精读与考频提示）、猜一猜（四宫格图像记忆法）。支持目标分/领域/时长设置、后端API地址配置与完整接口文档。",
      file: "Lingo.html",
      category: "text",
      date: "2026-10-16",
      cover: "lingo/assets/shot-home.png"
    },
    {
      id: "13",
      title: "死神VS火影 HD：重制版",
      icon: "fas fa-fire-alt",
      description: "经典开源2D动作格斗死神VS火影高清手机重制版：AI超分画质重构、4K视差舞台、一护/鸣人/佐助/冬狮郎四英雄、三段普攻连段、瞬步、替身术脱离、满能量卍解觉醒与超杀特写，适配手机虚拟摇杆与本地存档。",
      file: "BleachVsNaruto.html",
      category: "other",
      date: "2026-10-12",
      cover: "bvn-hd/assets/cover.jpg"
    },
    {
      id: "12",
      title: "心动来信",
      icon: "fas fa-heart",
      description: "男主视角的原创温馨恋爱经营游戏：六位成年女主、六章剧情与拍摄、72 张羁绊、培养许愿、约会短信、城市漫步、公司经营与唐梨的竖屏直播。支持本地存档。",
      file: "WarmSignal.html",
      category: "other",
      date: "2026-10-09",
      cover: "warm-signal/assets/city.jpg"
    },
    {
      id: "11",
      title: "热搜清屏",
      icon: "fas fa-fire",
      description: "微博公开热搜与竖屏挂机割草：复读增殖、扩音清源、上下文破盾和降温清场。36关、六首领、三角色、八武器、永久成长与原创剧情插画，支持手机摇杆和本地存档。",
      file: "HotSearchReaping.html",
      category: "other",
      date: "2026-10-08",
      cover: "hotsearch-reaping/assets/sprout.png"
    },
    {
      id: "10",
      title: "霓虹四季",
      icon: "fas fa-leaf",
      description: "原创合成与街区修复游戏：四季剧情、64 项工程、40 条普通链、8 条秘密配方、16 个生成器、独立夜市、四种小游戏、信任与记忆相册。支持手机触控和本地存档。",
      file: "NeonSeasons.html",
      category: "other",
      date: "2026-10-01",
      cover: "neon-seasons/assets/cover.png"
    },
    {
      id: "9",
      title: "劫速街区 3D",
      icon: "fas fa-car",
      description: "Blender 原创车模的 3D 赛车肉鸽：反打漂移、双喷出弯、CWW 连喷、尾流换速与共享加速轨。24 张赛道、六站锦标赛、24 种改件、八步驾校和手机多指操作。",
      file: "VelocityHeist.html",
      category: "other",
      date: "2026-10-01",
      cover: "velocity-heist/lobby-art.png"
    },
    {
      id: "8",
      title: "回路暴走",
      icon: "fas fa-gamepad",
      description: "俯视角原创肉鸽割草：八向走位织线、闭环清算、夺弹返还与原位回声。三角色、三首领、24 个构筑协议、永久养成及手机多指操作。",
      file: "CircuitRiot.html",
      category: "other",
      date: "2026-09-30",
      cover: "circuit-riot/lobby-art.png"
    },
    {
      id: "7",
      title: "裂潮：霓虹清场",
      icon: "fas fa-gamepad",
      description: "原创手机端 2D 横版动作割草：三名英雄、三章首领、六种觉醒武器、局内构筑与永久强化。支持多指触控、键盘、无尽挑战和本地存档。",
      file: "NeonReaping.html",
      category: "other",
      date: "2026-09-30",
      cover: "neon-reaping/cover.svg"
    },
    {
      id: "1",
      title: "OCR英文识别工具",
      icon: "fas fa-file-alt",
      description: "使用OCR技术识别英文文本，支持图片上传和文本提取",
      file: "ORCEnglishTool.html",
      category: "text",
      date: "2025-10-22",
      cover: "https://images.unsplash.com/photo-1574103188526-4faaa363a358?ixlib=rb-1.2.1&auto=format&fit=crop&w=600&q=80"
    },
    {
      id: "2",
      title: "PDF查看器",
      icon: "fas fa-file-pdf",
      description: "上传PDF文件进行查看，双击单词可添加到单词册，支持导出单词到Word文档",
      file: "PDFViewer.html",
      category: "other",
      date: "2026-04-28",
      cover: "https://images.unsplash.com/photo-1513506003901-1e6a229e2d15?ixlib=rb-1.2.1&auto=format&fit=crop&w=600&q=80"
    },
    {
      id: "3",
      title: "影视剧观影存储时间胶囊",
      icon: "fas fa-film",
      description: "爱奇艺风格片单：搜索百度百科自动识别电影/电视剧/综艺/动漫及题材、平台、地区、年代，支持多维度筛选与评价",
      file: "MovieTimeCapsule.html",
      category: "other",
      date: "2026-08-20",
      cover: "https://images.unsplash.com/photo-1558435186-d31d126391fa?ixlib=rb-1.2.1&auto=format&fit=crop&w=600&q=80"
    },
    {
      id: "4",
      title: "Shader Graph 蓝图模拟器",
      icon: "fas fa-project-diagram",
      description: "Unity Shader Graph 中文可视化教学：像官方编辑器一样创建/连线节点，节点详情栏含中文介绍、端口参数、公式与HLSL代码，内置点积官方示例课程与数据流动效",
      file: "ShaderGraphBlueprint.html",
      category: "code",
      date: "2026-09-19",
      cover: "https://images.unsplash.com/photo-1518770660439-4636190af475?ixlib=rb-1.2.1&auto=format&fit=crop&w=600&q=80"
    },
    {
      id: "5",
      title: "Jev赛马事务所",
      icon: "fas fa-horse-head",
      description: "赛马娘风格训练与竞速模拟：一批六匹赛马由一次 Jev API 请求分别规划跑法，训练速度、耐力、力量、根性与智力，参加不同距离赛事。",
      file: "JevUmaRacing.html",
      category: "other",
      date: "2026-09-23",
      cover: "https://images.unsplash.com/photo-1534307678495-0c6dcb8f0c25?auto=format&fit=crop&w=900&q=80"
    },
    {
      id: "6",
      title: "QQ 风格大模型群聊",
      icon: "fab fa-qq",
      description: "QQ聊天界面风格的大模型多智能体群聊工作台：支持多模型协同讨论、局域网大模型(vLLM/Ollama)与公网模型接入、模型设置管理及跨域代理支持",
      file: "LLMGroupChat.html",
      category: "code",
      date: "2026-09-28",
      cover: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=800&q=80"
    }
  ],
  //笔记
  notes: [
    {
      id: "18",
      title: "CS336 Lecture 2：PyTorch 与大模型资源核算",
      icon: "fas fa-server",
      description: "基于 lecture_02.py 整理：草稿纸估算 70B 训练耗时与显存上界、fp16/bf16/fp8/nvfp4 精度对比、einops 写法、FLOPs/MFU、算术强度 Roofline、6ND 法则、手写 AdaGrad 及梯度累积与激活检查点。",
      file: "notes/CS336_Lecture02_PyTorch与资源核算.md",
      date: "2026-12-28",
      cover: "image/cs336_lec02/deep-network.png"
    },
    {
      id: "17",
      title: "字节级 BPE 分词器完全指南（CS336 作业一）",
      icon: "fas fa-microchip",
      description: "从 low 到 lowest 图解字节级 BPE：预分词与词频压缩、字典序平局规则、倒排索引+惰性最大堆+并行分块 19 倍加速、Encode/Decode 工程细节与自定义词元 Embedding 预热对照实验。",
      file: "notes/字节级BPE分词器_CS336作业一.md",
      date: "2026-12-28",
      cover: "image/bpe_cs336/01_tokenization_granularity.png"
    },
    {
      id: "1",
      title: "计划表",
      icon: "fas fa-calendar-alt",
      description: "个人学习计划和时间安排",
      file: "notes/计划表.md",
      date: "2025-09-25",
      cover: "https://images.unsplash.com/photo-1441974231531-c6227db76b6e?ixlib=rb-1.2.1&auto=format&fit=crop&w=600&q=80"
    },
    {
      id: "2",
      title: "研一_2025.9.19",
      icon: "fas fa-graduation-cap",
      description: "研究生一年级学习笔记",
      file: "notes/研一_2025.9.19.md",
      date: "2025-09-19",
      cover: "https://images.unsplash.com/photo-1506744038136-46273834b3fb?ixlib=rb-1.2.1&auto=format&fit=crop&w=600&q=80"
    },
    {
      id: "3",
      title: "研一_2025.9.21",
      icon: "fas fa-graduation-cap",
      description: "研究生一年级学习笔记",
      file: "notes/研一_2025.9.21.md",
      date: "2025-09-21",
      cover: "https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?ixlib=rb-1.2.1&auto=format&fit=crop&w=600&q=80"
    },
    {
      id: "4",
      title: "研一_2025.9.23",
      icon: "fas fa-graduation-cap",
      description: "研究生一年级学习笔记",
      file: "notes/研一_2025.9.23.md",
      date: "2025-09-23",
      cover: "https://images.unsplash.com/photo-1472214103451-9374bd1c798e?ixlib=rb-1.2.1&auto=format&fit=crop&w=600&q=80"
    },
    {
      id: "5",
      title: "MarkdownLateX数学公式和符号表",
      icon: "fas fa-square-root-alt",
      description: "Markdown和LaTeX数学公式语法参考",
      file: "notes/MarkdownLateX数学公式和符号表.md",
      date: "2025-09-23",
      cover: "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?ixlib=rb-1.2.1&auto=format&fit=crop&w=600&q=80"
    },
    {
      id: "6",
      title: "研一_2025.9.25",
      icon: "fas fa-graduation-cap",
      description: "研究生一年级学习笔记",
      file: "notes/研一_2025.9.25.md",
      date: "2025-09-25",
      cover: "https://images.unsplash.com/photo-1439066615861-d1af74d74000?ixlib=rb-1.2.1&auto=format&fit=crop&w=600&q=80"
    },
    {
      id: "7",
      title: "专业名称缩写",
      icon: "fas fa-book",
      description: "专业术语和缩写对照表",
      file: "notes/专业名称缩写.md",
      date: "2025-09-25",
      cover: "https://images.unsplash.com/photo-1447752875215-b2761acb3c5d?ixlib=rb-1.2.1&auto=format&fit=crop&w=600&q=80"
    },
    {
      id: "8",
      title: "研一_2025.9.27",
      icon: "fas fa-graduation-cap",
      description: "研究生一年级学习笔记",
      file: "notes/研一_2025.9.27.md",
      date: "2025-09-27",
      cover: "https://images.unsplash.com/photo-1501854140801-50d01698950b?ixlib=rb-1.2.1&auto=format&fit=crop&w=600&q=80"
    },
    {
      id: "9",
      title: "Informer代码学习层次",
      icon: "fas fa-code",
      description: "Informer模型代码学习笔记",
      file: "notes/Informer代码学习.md",
      date: "2025-09-29",
      cover: "https://images.unsplash.com/photo-1470252649378-9c29740c9fa8?ixlib=rb-1.2.1&auto=format&fit=crop&w=600&q=80"
    },
    {
      id: "10",
      title: "python函数汇总",
      icon: "fab fa-python",
      description: "Python常用函数和语法总结",
      file: "notes/python函数汇总.md",
      date: "2025-10-10",
      cover: "https://images.unsplash.com/photo-1464278533981-50106e6176b1?ixlib=rb-1.2.1&auto=format&fit=crop&w=600&q=80"
    },
    {
      id: "11",
      title: "vscode_python快捷输入",
      icon: "fas fa-keyboard",
      description: "VSCode快速输入Python代码片段方法",
      file: "notes/vscode快速输入python main函数和各种代码片段方法.md",
      date: "2025-10-10",
      cover: "https://images.unsplash.com/photo-1502082553048-f009c37129b9?ixlib=rb-1.2.1&auto=format&fit=crop&w=600&q=80"
    },
    {
      id: "12",
      title: "研一_2025.10.18",
      icon: "fas fa-graduation-cap",
      description: "研究生一年级学习笔记",
      file: "notes/研一_2025.10.18.md",
      date: "2025-10-18",
      cover: "https://images.unsplash.com/photo-1499002238440-d264edd596ec?ixlib=rb-1.2.1&auto=format&fit=crop&w=600&q=80"
    },
    {
      id: "13",
      title: "研一_2025.11.2",
      icon: "fas fa-graduation-cap",
      description: "研究生一年级学习笔记",
      file: "notes/研一_2025.11.2.md",
      date: "2025-11-02",
      cover: "https://images.unsplash.com/photo-1518495973542-4542c06a5843?ixlib=rb-1.2.1&auto=format&fit=crop&w=600&q=80"
    },
    {
      id: "14",
      title: "研一_2025.11.13",
      icon: "fas fa-graduation-cap",
      description: "图像处理期末",
      file: "notes/研一_2025.11.13.md",
      date: "2025-11-13",
      cover: "https://images.unsplash.com/photo-1454496522488-7a8e488e8606?ixlib=rb-1.2.1&auto=format&fit=crop&w=600&q=80"
    },{
      id: "15",
      title: "新中特期末",
      icon: "fas fa-graduation-cap",
      description: "新中特期末",
      file: "notes/新中特期末.md",
      date: "2025-11-24",
      cover: "https://images.unsplash.com/photo-1500534314209-a25ddb2bd429?ixlib=rb-1.2.1&auto=format&fit=crop&w=600&q=80"
    },{
      id: "16",
      title: "研究生英语期末",
      icon: "fas fa-graduation-cap",
      description: "研究生英语期末",
      file: "notes/研究生英语期末.md",
      date: "2025-12-10",
      cover: "https://images.unsplash.com/photo-1426604966848-d7adac402bff?ixlib=rb-1.2.1&auto=format&fit=crop&w=600&q=80"
    }
  ],
  categories: {
    text: "文本处理",
    code: "代码工具",
    image: "图片处理",
    other: "其他工具"
  },
  version: "1.0.0",
  lastUpdated: "2026-12-28"
};

// 导出配置对象
if (typeof module !== 'undefined' && module.exports) {
  // Node.js 环境
  module.exports = dataConfig;
} else {
  // 浏览器环境
  window.dataConfig = dataConfig;
}
