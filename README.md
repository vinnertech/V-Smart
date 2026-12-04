# Smart Productivity Toolkit (PWA)

An offline-first, zero-backend Progressive Web App built with HTML5, CSS3, Vanilla JavaScript (ES6+), Bootstrap 5, IndexedDB, and Service Workers.

## Features
- **Smart Scientific Calculator + 15 Detailed Utility Tools**: Safe Shunting-yard expression parser (no `eval()`), DEG/RAD, keyboard support, detailed calculation breakdowns & formulas (GST, Discount, Percentage, Profit & Loss, EMI with yearly schedule, Simple & Compound Interest, Age, Date Difference, Unit Converter, Manual Currency Converter, Tip, Split Bill, BMI, Time Duration), and full Calculation History.
- **Advanced Notes Manager**: Rich-text formatting, checklists, categories, tags, colors, pin/favorite/archive/trash, debounced auto-save, voice-to-text, and TXT/HTML/Print-PDF export.
- **Smart Link Saver + Web Share Target**: Save/organize bookmarks, detect duplicates, Web Share API, and Android Share Sheet (`share_target`) integration when installed.
- **Email Templates, Contacts & Recipient Lists**: Unlimited templates with starter presets, live sample preview, WhatsApp sharing, CSV/TXT/XLSX import, downloadable sample CSV/TXT files, personalization placeholders (`{{name}}`, `{{email}}`, `{{company}}`, `{{position}}`, `{{date}}`, `{{custom_field}}`), Gmail compose & `mailto:` fallback, and manual "Mark as Sent" progress tracking.
- **WhatsApp Templates & Number List Manager**: Message templates with starter presets, CSV/TXT/XLSX phone import, downloadable sample WhatsApp CSV/TXT files, country-code normalization, `wa.me` personalized launcher, and manual progress tracking.
- **Full Backup & Restore**: JSON full backup, selective merge/replace restore, CSV/TXT exports, and local storage usage indicator.

## Hosting on GitHub Pages
All paths are relative (`./`), so this app works out-of-the-box on GitHub Pages (`https://<username>.github.io/<repo-name>/`) with HTTPS enabled automatically:

1. Create a new GitHub repository and push all files in this folder (`index.html`, `manifest.json`, `service-worker.js`, `css/`, `js/`, `icons/`, `README.md`) to the `main` branch.
2. In your GitHub repository, go to **Settings → Pages**.
3. Under **Build and deployment**, select **Deploy from a branch**, choose `main` and `/ (root)`, then click **Save**.
4. Wait ~1–2 minutes for GitHub Pages to publish your HTTPS URL.
5. Open the HTTPS URL on desktop or Android Chrome to install the PWA and enable offline mode + Android Share Sheet link saving.

## Local Testing
```powershell
php -S 127.0.0.1:8080
```
Open `http://localhost:8080` in Chrome or Edge.
