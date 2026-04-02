import 'dotenv/config';
import puppeteer from 'puppeteer';
import { mkdirSync, writeFileSync } from 'node:fs';

const LMS_BASE = 'https://lms.miva.university';
const LOGIN_URL = `${LMS_BASE}/login/index.php`;
const COURSE_URL = `${LMS_BASE}/course/view.php?id=75`;

const { LMS_EMAIL, LMS_PASSWORD } = process.env;

if (!LMS_EMAIL || !LMS_PASSWORD) {
  console.error('Missing LMS_EMAIL or LMS_PASSWORD in .env');
  process.exit(1);
}

const browser = await puppeteer.launch({ headless: false });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });

// --- Login (CAS SSO at sis.miva.university) ---
console.log('Navigating to login page...');
await page.goto(LOGIN_URL, { waitUntil: 'networkidle2' });
console.log(`Redirected to: ${page.url()}`);

// Wait for the CAS login form to render (Next.js/Chakra UI app)
await page.waitForSelector('input[name="email"]', { timeout: 15000 });

console.log('Filling credentials...');
await page.type('input[name="email"]', LMS_EMAIL);
await page.type('input[name="password"]', LMS_PASSWORD);

// Click the Login button and wait for navigation back to LMS
console.log('Clicking login...');
await Promise.all([
  page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 30000 }),
  page.click('button.chakra-button'),
]);

const currentUrl = page.url();
console.log(`Post-login URL: ${currentUrl}`);

if (currentUrl.includes('/cas/login') || currentUrl.includes('/login/')) {
  console.error('Login failed — still on login page. Check your credentials.');
  mkdirSync('output', { recursive: true });
  const html = await page.content();
  writeFileSync('output/login-failed.html', html, 'utf-8');
  console.error('Saved failed page to output/login-failed.html for inspection.');
  await browser.close();
  process.exit(1);
}

console.log('Logged in successfully!');

// --- Navigate to course page ---
console.log(`\nNavigating to course page: ${COURSE_URL}`);
await page.goto(COURSE_URL, { waitUntil: 'networkidle2' });
console.log(`Course page URL: ${page.url()}`);

// --- Extract all links ---
const allLinks = await page.evaluate(() => {
  return Array.from(document.querySelectorAll('a[href]')).map(a => ({
    href: a.href,
    text: a.textContent.trim(),
  }));
});

console.log(`\nFound ${allLinks.length} total links on the page.\n`);

// --- Categorize links ---
function categorize(links) {
  const resources = [];
  const pluginFiles = [];
  const folders = [];
  const other = [];

  for (const link of links) {
    const { href } = link;
    if (href.includes('/mod/resource/view.php')) {
      resources.push(link);
    } else if (href.includes('/pluginfile.php/')) {
      pluginFiles.push(link);
    } else if (href.includes('/mod/folder/view.php')) {
      folders.push(link);
    } else {
      other.push(link);
    }
  }

  return { resources, pluginFiles, folders, other };
}

const categorized = categorize(allLinks);

// --- Log to console ---
console.log(`=== Resources (mod/resource): ${categorized.resources.length} ===`);
for (const l of categorized.resources) console.log(`  ${l.text} -> ${l.href}`);

console.log(`\n=== Plugin Files (pluginfile.php): ${categorized.pluginFiles.length} ===`);
for (const l of categorized.pluginFiles) console.log(`  ${l.text} -> ${l.href}`);

console.log(`\n=== Folders (mod/folder): ${categorized.folders.length} ===`);
for (const l of categorized.folders) console.log(`  ${l.text} -> ${l.href}`);

console.log(`\n=== Other links: ${categorized.other.length} ===`);
for (const l of categorized.other) console.log(`  ${l.text} -> ${l.href}`);

// --- Save output ---
mkdirSync('output', { recursive: true });

const html = await page.content();
writeFileSync('output/course-page.html', html, 'utf-8');
console.log('\nSaved full HTML to output/course-page.html');

const linksData = {
  courseUrl: COURSE_URL,
  extractedAt: new Date().toISOString(),
  links: categorized,
};
writeFileSync('output/links.json', JSON.stringify(linksData, null, 2), 'utf-8');
console.log('Saved link data to output/links.json');

// --- Keep browser open for inspection ---
console.log('\nBrowser left open for manual inspection. Press Ctrl+C to close.');
