# NBA Course File Generator (Windows 11 Desktop App)

An installable Windows 11 (64-bit) desktop application for engineering college faculty in India to prepare NBA (National Board of Accreditation) course file documents:
1. **Course Plan** (Syllabus extraction, POs/PSOs, Performance Indicators, Course Outcomes with Bloom's levels, editable CO–PO–PSO matrix with one-line justifications)
2. **Lecture Plan** (Academic Calendar + Faculty Timetable PDF/OCR parsing, working-day date computation, proportional topic distribution, test/revision/buffer allocation)
3. **Practical / Lab Plan** (Lab CO extraction, Lab CO–PO–PSO matrix, week/date experiment scheduling)

All generated `.docx` documents preserve your institutional Word formatting (headers, footers, fonts, tables) in **both** `{{placeholder}}` templates and **plain** Word templates without placeholders, and all drafts & versioned `.docx` exports are saved privately per user in Supabase.

---

## Tech Stack

- **Desktop Shell:** Electron + Vite (`electron-vite`) + React 18 + TypeScript, packaged via `electron-builder` (NSIS x64 `.exe` installer)
- **UI:** Tailwind CSS + Radix UI (`shadcn/ui` patterns)
- **Authentication:** Supabase Auth (Email/Password + Google OAuth via system browser PKCE & `nbafile://auth-callback`, encrypted session storage via Electron `safeStorage`)
- **Database & Storage:** Supabase Postgres + Private Storage (`uploads`, `templates`, `generated`) secured via native `auth.uid()` Row Level Security policies
- **AI Backend:** Supabase Edge Functions (`supabase/functions/ai-orchestrator`) with versioned `prompts/v1/` and Zod schema validation (+ automatic single retry on schema failure). Default LLM: **Gemini** (`gemini-3.8-flash`), configurable in Settings.
- **Document Processing:** `docxtemplater` + `pizzip`, `@xmldom/xmldom` OOXML injector, `mammoth`, `docx`, `pdfjs-dist` + `tesseract.js` OCR fallback.

---

## Folder Structure

```text
├── build/                          # Windows icon (icon.ico)
├── samples/                        # Sample syllabus, PO/PSO, PI, calendar, timetable, lab, .docx templates
├── scripts/generate-assets.mjs     # Asset generator for icon & sample PDF/DOCX files
├── src/
│   ├── main/                       # Electron main process (nbafile:// protocol, OAuth deep link, CSP, IPC, updater)
│   ├── preload/                    # Sandboxed contextBridge API + safeStorage authStorage adapter
│   ├── shared/                     # Shared TypeScript interfaces & Zod schemas
│   └── renderer/src/               # React UI, Supabase Auth context, extractors, dual-mode .docx engine, scheduler
└── supabase/
    ├── migrations/                 # 0001_initial_schema.sql, 0002_rls_policies.sql, 0003_storage_buckets.sql
    └── functions/
        ├── _shared/                # Supabase Auth verification, LLM caller, Zod schemas, prompts/v1/
        └── ai-orchestrator/        # Edge Function entrypoint
```

---

## Step-by-Step Supabase Configuration Guide

### Step 1: Create a Supabase Project
1. Sign in at [supabase.com](https://supabase.com/dashboard) and click **New Project**.
2. Choose your organization, give the project a name (e.g., `nba-course-file`), set a strong database password, pick the closest region (e.g., **Mumbai (`ap-south-1`)**), and wait ~1–2 minutes for provisioning.
3. Open **Project Settings → API** (or **Connect / API Keys**) and note:
   - **Project URL** (`https://<your-project-ref>.supabase.co`)
   - **anon / public key** (or Publishable key)

### Step 2: Configure Email/Password & Google Sign-In
1. In Supabase Dashboard, go to **Authentication → Sign In / Providers**.
2. **Email Provider**: Ensure **Email** is enabled. *(Optional during initial local testing: you can toggle off **Confirm email** if you want instant email/password sign-up without clicking a verification email, or keep it enabled for production.)*
3. **URL Configuration (Redirect URLs for Desktop OAuth)**:
   - Go to **Authentication → URL Configuration**.
   - Set **Site URL** to `nbafile://app/` (or `http://localhost:5173` during dev).
   - Under **Redirect URLs**, add:
     - `nbafile://auth-callback`
     - `nbafile://auth-callback/**`
   - Click **Save**.
4. **Google OAuth Provider**:
   - Open [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services → OAuth consent screen** (configure External app name & test users if not published).
   - Go to **Credentials → Create Credentials → OAuth client ID → Web application**.
   - Under **Authorized redirect URIs**, add Supabase's callback URL:
     ```text
     https://<your-project-ref>.supabase.co/auth/v1/callback
     ```
   - Copy the generated **Client ID** and **Client Secret**.
   - Back in Supabase Dashboard → **Authentication → Sign In / Providers → Google**, toggle **Enable Sign in with Google** ON, paste the **Client ID** and **Client Secret**, and save.

### Step 3: Run SQL Migrations & Storage Policies
Apply the three SQL files in order via **Supabase Dashboard → SQL Editor → New query** (copy/paste each file and click **Run**) or via the Supabase CLI:

1. `supabase/migrations/0001_initial_schema.sql` — Creates `templates`, `courses`, `course_inputs`, `course_outcomes`, `co_po_mapping`, `documents`, `lecture_inputs`, `lab_inputs`, and `user_settings` (with `user_id UUID` referencing `auth.users(id)`).
2. `supabase/migrations/0002_rls_policies.sql` — Enables Row Level Security on every table using `auth.uid()`.
3. `supabase/migrations/0003_storage_buckets.sql` — Creates private buckets (`uploads`, `templates`, `generated`) and storage RLS policies restricting `{user_id}/{course_id}/...` paths to `auth.uid()::text`.
4. `supabase/migrations/0004_table_grants.sql` — Grants schema usage and table DML privileges on all `public` tables to the `authenticated` role.

Or push all migrations via Supabase CLI:
```bash
npm install -g supabase
supabase login
supabase link --project-ref <your-project-ref>
supabase db push
```

### Step 4: Configure AI Secrets & Deploy the Edge Function
LLM API keys are **never** stored in the desktop app. Set your Gemini key in Supabase Edge Function secrets and deploy `ai-orchestrator`:

```bash
supabase secrets set GEMINI_API_KEY=your_gemini_api_key
# Optional if switching provider in App Settings:
# supabase secrets set OPENAI_API_KEY=...
# supabase secrets set ANTHROPIC_API_KEY=...

supabase functions deploy ai-orchestrator --no-verify-jwt
```

> Why `--no-verify-jwt`? The `ai-orchestrator` Edge Function verifies the caller's Supabase Auth JWT directly via `supabase.auth.getUser(token)` inside `supabase/functions/_shared/auth.ts`, which works consistently with both legacy HS256 and newer ECC/ES256 Supabase JWT signing keys.

*(You can also set `GEMINI_API_KEY` from **Supabase Dashboard → Edge Functions → Manage Secrets**.)*

### Step 5: Configure Desktop `.env`
Copy `.env.example` to `.env` in the repository root:

```bash
cp .env.example .env
```

Fill in `.env`:
```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...
VITE_APP_PROTOCOL=nbafile
```

### Step 6: Install Dependencies & Run in Development
Requires **Node.js 20+ LTS** (tested on Node v26.14.0 on Windows 11).

```bash
npm install
# If npm v11 skipped Electron's install script, ensure the Electron binary is downloaded:
node node_modules/electron/install.js
```

Run typechecks, unit tests, and development mode:
```bash
npm run typecheck
npm test
npm run dev
```

### Step 7: Build the Windows 11 x64 Installer (.exe)
Ensure `.env` is present at build time (Vite bundles your public `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` into the build), then run:

```bash
npm run build:win
```

The NSIS installer (`NBA Course File Generator-Setup-1.0.0-x64.exe`) is generated in `dist/`. Installing it registers `nbafile://` on Windows 11 so Google OAuth works smoothly from the installed desktop app.

> **Windows Packaging Note (`winCodeSign` Symlink Error):** If `electron-builder` fails extracting `winCodeSign-2.6.0.7z` on `darwin/.../libcrypto.dylib` with *"A required privilege is not held by the client"*, either enable **Windows Developer Mode** (*Settings → System → For developers*), run the terminal as **Administrator**, or extract `winCodeSign-2.6.0.7z` manually (excluding `darwin/`) into `%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\winCodeSign-2.6.0`.

---

## End-to-End Verification with Sample Data

The `samples/` folder contains ready-to-use files to verify every tab:
1. Sign in via Email/Password or Google and create a course (`CSC501` — `Database Management Systems`, `Sem V`, `2025-26`).
2. **Tab 1 (Course Plan):**
   - Upload `samples/01_sample_syllabus_DBMS.pdf` (or paste `samples/01_sample_syllabus_DBMS.txt`).
   - Paste `samples/02_sample_POs_PSOs.txt` and click **Parse PO/PSO**.
   - Paste `samples/03_sample_performance_indicators.txt` and click **Parse PIs**.
   - Click **Extract Syllabus & COs** (verifies exact COs from the syllabus are preserved).
   - Click **Generate CO–PO Matrix** and review/edit cell levels and justifications.
   - Upload `samples/templates/Course_Plan_Placeholder_Template.docx` (Mode A) or `samples/templates/Course_Plan_Plain_Template.docx` (Mode B — review & confirm mapping in the Template Analysis panel), then click **Generate & Download .docx**.
3. **Tab 2 (Lecture Plan — unlocked after Tab 1):**
   - Upload `samples/04_sample_academic_calendar.pdf` and verify dates/holidays/IA exams.
   - Upload `samples/05_sample_faculty_timetable.pdf` and verify `CSC501` slots.
   - Click **Build Lecture Plan**, edit any row if desired, upload `samples/templates/Lecture_Plan_Placeholder_Template.docx`, and generate `.docx`.
4. **Tab 3 (Practical / Lab Plan — enabled by default):**
   - Paste or upload `samples/06_sample_lab_syllabus.txt`, click **Extract Lab COs & Experiments**, generate the Lab CO–PO matrix, upload `samples/templates/Practical_Plan_Placeholder_Template.docx`, and generate `.docx`.
