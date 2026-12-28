# Stored packages

`xlsx-0.20.3.tgz` is SheetJS, the free tool that reads Flipkart's old-format `.xls` files (`services/xlsConvert.service.js`).

- **Why it is here:** npm only has 0.18.5, which has two known security problems (CVE-2023-30533 and CVE-2024-22363). SheetJS publishes the fixed versions only on its own site. Keeping the file here means `npm ci` doesn't depend on that site.
- **Source:** https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz
- **SHA-256:** `8dc73fc3b00203e72d176e85b50938627c7b086e607c682e8d3c22c02bb99fe8`

`npm audit` may not warn about later problems in this file, so check https://cdn.sheetjs.com/ for new versions now and then. To update: put the new file here, then run `npm install -w backend ./backend/vendor/<file>`.
Don't run `npm install xlsx`: it brings the unsafe version back.
