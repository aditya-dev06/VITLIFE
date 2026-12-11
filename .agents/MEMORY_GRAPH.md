# VIT Life — Codebase Memory Graph

> Read this file and [memory-graph.json](file:///C:/Users/Aditya%20Prakash/Documents/antigravity/excited-newton/.agents/memory-graph.json) at the start of future tasks instead of scanning multi-thousand-line files repeatedly. Keep both synchronized whenever modules, endpoints, or architecture invariants change.

## High-Level Architecture

```mermaid
flowchart LR
  User["Student Browser / PWA"] --> Edge["Vercel Edge (vercel.json CSP & Cache Headers)"]
  Edge --> Shell["App.jsx (Auth/Guest, Deep Links, CommandPalette Ctrl+K)"]
  Shell --> Dash["Dashboard.jsx (Classes, Mess, Events, Opportunities)"]
  Shell --> Toolkit["AcademicToolkit.jsx (75% Attendance + CGPA)"]
  Shell --> Time["TimetablePage.jsx (VTOP Parser + Grid)"]
  Shell --> Comm["CommunityPage.jsx (PYQ Hub + Real-time Chat)"]
  Shell --> Campus["CampusLife.jsx (Clubs, Events, Recruitments, Admin)"]
  Shell --> Faculty["FacultyDirectory.jsx (494 Cabins, Lazy Data)"]
  Shell --> Market["MarketplacePage.jsx (P2P Buy & Sell)"]
  Shell --> Profile["EditProfileModal.jsx (Profile, Security, Privacy)"]

  Comm <--> Pusher["Pusher Channels (Real-Time + Notifications)"]
  Shell --> API["Express 5 API (server/server.js)"]
  API --> Sec["server/securityUtils.js (Magic Bytes, LRU, RegExp, Validation)"]
  API --> AI["Gemini AI + server/humorEngine.js"]
  API --> DB["MongoDB Atlas (JSON fallback)"]
  API --> Redis["Upstash / ioredis (Presence, Relay, Chat Cache)"]
  API --> Cloud["Cloudinary / Uploads"]
```

## Quick Lookup Index

| Concern | Primary File(s) | Notes |
|---|---|---|
| Entry & Providers | `src/main.jsx`, `index.html` | Theme init in `<head>` prevents light-mode FOUC; pinch-zoom enabled |
| Routing, Shell & Dock | `src/App.jsx`, `src/components/AppSidebar.jsx`, `src/components/Dock.jsx` | Parses `?tab=`, `#hash`, and SEO paths; desktop sidebar >=768px (`PYQ Papers`), mobile dock <768px (`PYQs`) |
| Global Search (`Ctrl+K`) | `src/components/CommandPalette.jsx` | Lazy-loads `facultyDirectory.js` only when opened |
| Attendance & CGPA | `src/components/AcademicToolkit.jsx` | Syncs with `user.timetable` + `POST /api/user/profile` + `localStorage` |
| Profile, Security & Privacy | `src/components/EditProfileModal.jsx` | 3 tabs: Profile, Security (`change-password`, sessions, `activity`), Preferences/Privacy (`export`) |
| Accessible Modal, Confirm & Toasts | `src/components/ui/AccessibleModal.jsx`, `src/components/ui/ConfirmProvider.jsx`, `src/components/ui/ToastProvider.jsx` | Focus restore, `Escape`, scroll lock, Promise-based `useConfirm()`, SVG toasts; mobile toasts sit above Dock |
| Real-time WS & PYQ AI Tutor | `src/utils/wsClient.js`, `src/components/PyqAiTutorModal.jsx`, `src/styles/obsidian-frost.css` | Authenticated `/ws` WebSocket + `/api/papers/ask-pyq/stream` SSE, Monochrome Black + Frost Glass theme |
| Marketplace P2P | `src/components/MarketplacePage.jsx` | Guest-guarded posting/reporting, uppercase DM participant IDs, `PATCH /api/marketplace/items/:id` Sold toggle |
| Service Worker & Manifest | `public/sw.js`, `public/manifest.json` | Network-first HTML, cache-first static with cloned `Response`, split icon purposes, `/?tab=toolkit` shortcut |
| Backend Security Primitives | `server/securityUtils.js`, `server/securityUtils.test.js` | Escaped regexes, buffer magic-bytes check, bounded LRU, exact DM auth (7/7 unit tests) |
| Backend Routes | `server/server.js` | Auth/Sessions `L3112-4505`, Mess `L4507+`, PYQ `L4844+`, Market `L5775+` (`PATCH` sold toggle), Relay `L6575+`, Chat `L7080+` |

## Cross-Module Custom Events & Storage Keys

- **Events**: `active-chat-channel-changed`, `switch-chat-channel`, `channel-mute-toggled`, `session-expired`
- **Storage**: `ds_ai_token`, `ds_ai_user`, `ds_guest_user`, `vite-ui-theme`, `ds_ai_theme`, `vit_reduced_motion`, `ds_selected_mess`, `vit_muted_channels`, `vit_attendance_v1`, `vit_gpa_v1`

## Critical Invariants

1. **CSS Tokens**: Legacy variables (`--primary`, `--bg-deep`, `--text-primary`, `--success`, `--warning`, `--danger`) hold raw HSL channels (`hsl(var(--primary))`). shadcn tokens (`--card`, `--border`, `--destructive`) already contain `hsl(...)` and must NOT be wrapped again.
2. **Auth Token Binding**: `tokenVerificationCache` uses a bounded LRU+TTL map (`30s`) and must be invalidated immediately on password change, logout, and session revocation.
3. **DM Authorization**: `dm_<regA>_<regB>` channels authorize ONLY exact segment matches (`isExactDmParticipant`), never substring `.includes()`.
4. **Git Hygiene**: Never stage `.mimosa/`, `.env*`, `server/data/secret.key`, `server/data/users.json`, or `batch-ocr.mjs`.
