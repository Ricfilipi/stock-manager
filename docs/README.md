# Capturas reais / Real screenshots

Run the browser smoke script with screenshot capture enabled:

```bash
CAPTURE_SCREENSHOTS=1 python test/smoke-browser.py
```

Optional: set `CHROMIUM_PATH` to the Chromium executable. The script uses a temporary database, captures the seeded demo before interaction, and exercises the real interface. No mockup is provided in place of an actual screenshot.
