# Nihongo Studio (Web + SQL Server)

Ứng dụng học tiếng Nhật hiện đại theo phong cách Japanese Studio, dùng chung cơ sở dữ liệu **SQL Server (`NihongoDb`)** với bản Desktop `Nihongo_DotNet`.

## Kiến trúc thư mục

```
Nihongo_Web/
├── api/                        # Backend — ASP.NET Core Minimal API (.NET 11)
│   ├── Program.cs              # Bootstrap DI, CORS, static files, route mapping
│   ├── Contracts/              # DTO Request/Response tách theo miền nghiệp vụ
│   │   ├── CatalogContracts.cs
│   │   ├── LearningContracts.cs
│   │   └── GameContracts.cs
│   ├── Infrastructure/         # Tầng truy cập dữ liệu SQL Server / SQLite fallback
│   │   └── NihongoDbService.cs
│   ├── Services/               # Dịch vụ nội dung (Khóa N3, Tập dịch, NotebookLM, Classroom, FSRS, Quiz 10)
│   │   └── ExtraContentService.cs
│   └── Endpoints/              # Nhóm route REST API theo chức năng
│       ├── CatalogEndpoints.cs
│       ├── LearningEndpoints.cs
│       └── GameEndpoints.cs
├── web/                        # Frontend — React 19 + TypeScript + Vite
│   └── src/
│       ├── app/                # Root App & cấu hình điều hướng (navigation.ts)
│       ├── layout/             # Khung giao diện (Sidebar, RestoreBar)
│       ├── components/         # UI dùng chung (AudioButton, AnimeHeroBanner, KanjiModal, KanjiDrawCanvas, JpText, NavIcons, SakuraLayer)
│       ├── services/           # Tầng gọi API tách module (http, catalogApi, learningApi, gameApi, speech)
│       ├── types/              # TypeScript interfaces tách theo miền (catalog, learning, game)
│       ├── features/           # 10 module tính năng độc lập (overview, alphabet, vocabulary, kanji, grammar, lessons, sentences, review, game, progress)
│       └── styles/             # Design System tách lớp (tokens.css, base.css, components.css)
├── data/                       # Học liệu tĩnh (Courses N3, Sentences, NotebookGrammar, Classroom)
├── Nihongo.Web.slnx            # Solution .NET
└── start_web.ps1               # Script khởi chạy nhanh một lệnh
```

## Cách chạy

- **Chạy gọn 1 máy chủ (Production / sử dụng hằng ngày):**
  ```powershell
  .\start_web.ps1
  ```
  Mở trình duyệt tại `http://localhost:5178`.

- **Chế độ phát triển giao diện (Hot Reload):**
  - Terminal 1 (API): `dotnet run --project .\api\Nihongo.Api.csproj`
  - Terminal 2 (UI): `cd .\web; npm run dev` → mở `http://localhost:5173`.
