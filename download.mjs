import 'dotenv/config';
import puppeteer from 'puppeteer';
import { mkdirSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';

// --- Config ---
const LMS_BASE = 'https://lms.miva.university';
const LOGIN_URL = `${LMS_BASE}/login/index.php`;
const COURSES_URL = `${LMS_BASE}/my/courses.php`;
const OUTPUT_BASE = 'downloads';

// Pass course IDs as args to download specific courses, or none for all
// Usage: node download.mjs              (all courses)
//        node download.mjs 75 80 92     (specific course IDs only)
const specificIds = process.argv.slice(2).map(Number).filter(Boolean);

const { LMS_EMAIL, LMS_PASSWORD } = process.env;
if (!LMS_EMAIL || !LMS_PASSWORD) {
  console.error('Missing LMS_EMAIL or LMS_PASSWORD in .env');
  process.exit(1);
}

mkdirSync(OUTPUT_BASE, { recursive: true });
mkdirSync('output', { recursive: true });

// --- Helpers ---
function sanitize(name) {
  return name.replace(/[\/\\:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim();
}

function sanitizeFolder(name) {
  return name.replace(/[\/\\:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim();
}

async function downloadFile(url, filename, dir, cookieHeader) {
  try {
    const res = await fetch(url, {
      headers: { Cookie: cookieHeader },
      redirect: 'follow',
    });
    if (!res.ok) {
      console.error(`    DOWNLOAD FAILED (${res.status}): ${url}`);
      return false;
    }

    const disposition = res.headers.get('content-disposition');
    if (disposition) {
      const match = disposition.match(/filename\*?=(?:UTF-8''|"?)([^";]+)/i);
      if (match) filename = decodeURIComponent(match[1].replace(/"/g, ''));
    } else {
      const urlFilename = decodeURIComponent(url.split('/').pop().split('?')[0]);
      if (urlFilename && urlFilename.includes('.')) filename = urlFilename;
    }

    // Skip non-PDF files (html, SCORM modules, etc.)
    if (filename.endsWith('.html') || filename.endsWith('.htm')) {
      console.log(`    Skipping non-PDF: ${filename}`);
      return false;
    }

    const filePath = path.join(dir, sanitize(filename));
    const buffer = Buffer.from(await res.arrayBuffer());

    // Skip tiny files (likely error pages)
    if (buffer.length < 1000) {
      console.log(`    Skipping tiny file (${buffer.length} bytes): ${filename}`);
      return false;
    }

    writeFileSync(filePath, buffer);
    console.log(`    -> ${sanitize(filename)} (${(buffer.length / 1024).toFixed(0)} KB)`);
    return true;
  } catch (err) {
    console.error(`    DOWNLOAD ERROR: ${err.message}`);
    return false;
  }
}

// --- Main ---
let browser = await puppeteer.launch({ headless: false });
let page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });

// --- Login ---
console.log('Logging in...');
await page.goto(LOGIN_URL, { waitUntil: 'networkidle2' });
await page.waitForSelector('input[name="email"]', { timeout: 15000 });
await page.type('input[name="email"]', LMS_EMAIL);
await page.type('input[name="password"]', LMS_PASSWORD);
await Promise.all([
  page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 30000 }),
  page.click('button.chakra-button'),
]);

if (page.url().includes('/cas/login') || page.url().includes('/login/')) {
  console.error('Login failed. Check credentials.');
  await browser.close();
  process.exit(1);
}
console.log('Logged in!\n');

const cookies = await page.cookies();
let cookieHeader = cookies.map(c => `${c.name}=${c.value}`).join('; ');

// --- Discover all courses ---
console.log('Discovering courses...');
await page.goto(COURSES_URL, { waitUntil: 'networkidle2' });

// Moodle courses page — extract course links
// Try multiple selectors since Moodle themes vary
let courses = await page.evaluate((base) => {
  const found = [];
  // Standard Moodle course links
  const links = document.querySelectorAll('a[href*="/course/view.php"]');
  for (const a of links) {
    const match = a.href.match(/course\/view\.php\?id=(\d+)/);
    if (match) {
      const id = parseInt(match[1]);
      const text = a.textContent.trim();
      // Skip empty or navigation-only links
      if (text && text.length > 2 && !found.some(c => c.id === id)) {
        found.push({ id, name: text, url: `${base}/course/view.php?id=${id}` });
      }
    }
  }
  return found;
}, LMS_BASE);

// If courses page didn't show them, try scrolling or clicking "show more"
if (courses.length === 0) {
  console.log('No courses found on courses page, checking dashboard...');
  await page.goto(`${LMS_BASE}/my/`, { waitUntil: 'networkidle2' });
  courses = await page.evaluate((base) => {
    const found = [];
    const links = document.querySelectorAll('a[href*="/course/view.php"]');
    for (const a of links) {
      const match = a.href.match(/course\/view\.php\?id=(\d+)/);
      if (match) {
        const id = parseInt(match[1]);
        const text = a.textContent.trim();
        if (text && text.length > 2 && !found.some(c => c.id === id)) {
          found.push({ id, name: text, url: `${base}/course/view.php?id=${id}` });
        }
      }
    }
    return found;
  }, LMS_BASE);
}

if (courses.length === 0) {
  console.error('Could not find any courses. Saving page for inspection.');
  writeFileSync('output/courses-page.html', await page.content(), 'utf-8');
  await browser.close();
  process.exit(1);
}

// Clean up course names (remove "Course name" prefix and excessive whitespace)
for (const c of courses) {
  c.name = c.name
    .replace(/^Course\s+name\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Sort by course level: 300 first, then 200, then 100, then others
function getCourseLevel(name) {
  const match = name.match(/\b(\d)\d{2}\b/);
  return match ? parseInt(match[1]) : 0;
}
courses.sort((a, b) => getCourseLevel(b.name) - getCourseLevel(a.name));

// Filter to specific IDs if provided
if (specificIds.length > 0) {
  courses = courses.filter(c => specificIds.includes(c.id));
  if (courses.length === 0) {
    console.error(`None of the specified course IDs (${specificIds.join(', ')}) were found.`);
    console.log('Available courses:');
    // Re-fetch all for display
    await page.goto(COURSES_URL, { waitUntil: 'networkidle2' });
    const all = await page.evaluate((base) => {
      const found = [];
      for (const a of document.querySelectorAll('a[href*="/course/view.php"]')) {
        const m = a.href.match(/course\/view\.php\?id=(\d+)/);
        if (m) {
          const id = parseInt(m[1]);
          const text = a.textContent.trim();
          if (text && text.length > 2 && !found.some(c => c.id === id))
            found.push({ id, name: text });
        }
      }
      return found;
    }, LMS_BASE);
    for (const c of all) console.log(`  ID ${c.id}: ${c.name}`);
    await browser.close();
    process.exit(1);
  }
}

console.log(`\nFound ${courses.length} course(s):\n`);
for (const c of courses) console.log(`  [${c.id}] ${c.name}`);
console.log('');

// Save course list
writeFileSync('output/courses.json', JSON.stringify(courses, null, 2), 'utf-8');

// --- Process each course ---
const allResults = {};

for (let ci = 0; ci < courses.length; ci++) {
  const course = courses[ci];
  const courseDir = path.join(OUTPUT_BASE, sanitizeFolder(course.name));
  mkdirSync(courseDir, { recursive: true });

  console.log(`\n${'='.repeat(60)}`);
  console.log(`COURSE ${ci + 1}/${courses.length}: ${course.name}`);
  console.log(`${'='.repeat(60)}`);

  // Skip already-downloaded courses (folder exists with PDF files)
  if (existsSync(courseDir)) {
    const existing = readdirSync(courseDir).filter(f => f.endsWith('.pdf'));
    if (existing.length > 0) {
      console.log(`  Already downloaded (${existing.length} PDFs). Skipping.`);
      allResults[course.name] = { id: course.id, results: [{ status: 'skipped_existing', count: existing.length }] };
      continue;
    }
  }

  // Navigate to course page (with recovery on failure)
  let allLinks;
  try {
    await page.goto(course.url, { waitUntil: 'networkidle2', timeout: 60000 });
    allLinks = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('a[href]')).map(a => ({
        href: a.href,
        text: a.textContent.trim(),
      }));
    });
  } catch (navErr) {
    console.log(`  Failed to load course page: ${navErr.message}`);
    // Try to recover browser
    try {
      await page.evaluate(() => true);
    } catch {
      console.log('  Browser crashed, relaunching...');
      try { await browser.close(); } catch {}
      browser = await puppeteer.launch({ headless: false });
      page = await browser.newPage();
      await page.setViewport({ width: 1280, height: 900 });
      await page.goto(LOGIN_URL, { waitUntil: 'networkidle2' });
      await page.waitForSelector('input[name="email"]', { timeout: 15000 });
      await page.type('input[name="email"]', LMS_EMAIL);
      await page.type('input[name="password"]', LMS_PASSWORD);
      await Promise.all([
        page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 30000 }),
        page.click('button.chakra-button'),
      ]);
      const nc = await page.cookies();
      cookieHeader = nc.map(c => `${c.name}=${c.value}`).join('; ');
      console.log('  Recovered!');
    }
    allResults[course.name] = { id: course.id, results: [{ status: 'error', error: navErr.message }] };
    continue;
  }

  const targetLinks = new Map();
  for (const link of allLinks) {
    if (link.href.includes('/mod/resource/view.php') || link.href.includes('/mod/url/view.php')) {
      if (!targetLinks.has(link.href)) {
        const cleanText = link.text.replace(/\s+(File|URL)\s*$/, '').trim();
        targetLinks.set(link.href, cleanText);
      }
    }
  }

  console.log(`Found ${targetLinks.size} resource/URL links\n`);

  const courseResults = [];

  for (const [href, text] of targetLinks) {
    const i = courseResults.length + 1;
    console.log(`  [${i}/${targetLinks.size}] ${text}`);

    const tab = await browser.newPage();

    try {
      const response = await tab.goto(href, { waitUntil: 'networkidle2', timeout: 30000 });
      const finalUrl = tab.url();
      const contentType = response?.headers()?.['content-type'] || '';

      const pageData = await tab.evaluate(() => {
        const iframes = Array.from(document.querySelectorAll('iframe[src]')).map(f => f.src);
        const pluginLinks = Array.from(document.querySelectorAll('a[href*="pluginfile.php"]')).map(a => a.href);
        const objects = Array.from(document.querySelectorAll('object[data]')).map(o => o.data);
        const pdfLinks = Array.from(document.querySelectorAll('a[href$=".pdf"]')).map(a => a.href);
        const workaround = document.querySelector('.urlworkaround a');
        return { iframes, pluginLinks, objects, pdfLinks, workaroundUrl: workaround?.href || null };
      });

      let downloaded = false;

      // Priority 1: iframe with PDF (lms-assets or pluginfile pattern)
      const pdfIframes = pageData.iframes.filter(src =>
        src.includes('.pdf') || src.includes('lms-assets') || src.includes('pluginfile.php')
      );
      if (pdfIframes.length > 0) {
        for (const src of pdfIframes) {
          downloaded = await downloadFile(src, text + '.pdf', courseDir, cookieHeader) || downloaded;
        }
      }

      // Priority 2: pluginfile.php links
      if (!downloaded && pageData.pluginLinks.length > 0) {
        for (const url of pageData.pluginLinks) {
          downloaded = await downloadFile(url, text + '.pdf', courseDir, cookieHeader) || downloaded;
        }
      }

      // Priority 3: object embeds
      if (!downloaded && pageData.objects.length > 0) {
        for (const url of pageData.objects) {
          downloaded = await downloadFile(url, text + '.pdf', courseDir, cookieHeader) || downloaded;
        }
      }

      // Priority 4: direct PDF links
      if (!downloaded && pageData.pdfLinks.length > 0) {
        for (const url of pageData.pdfLinks) {
          downloaded = await downloadFile(url, text + '.pdf', courseDir, cookieHeader) || downloaded;
        }
      }

      // Priority 5: workaround URL (only if it points to a file)
      if (!downloaded && pageData.workaroundUrl) {
        const wu = pageData.workaroundUrl;
        if (wu.includes('.pdf') || wu.includes('pluginfile') || wu.includes('lms-assets')) {
          downloaded = await downloadFile(wu, text + '.pdf', courseDir, cookieHeader) || downloaded;
        }
      }

      // Priority 6: direct file response
      if (!downloaded && (finalUrl.includes('/pluginfile.php/') || contentType.includes('pdf') || contentType.includes('octet-stream'))) {
        downloaded = await downloadFile(finalUrl, text + '.pdf', courseDir, cookieHeader) || downloaded;
      }

      // Priority 7: external file link (Google Drive, etc.)
      if (!downloaded && !finalUrl.includes('lms.miva.university') && !finalUrl.includes('sis.miva.university')) {
        if (finalUrl.includes('drive.google.com') || finalUrl.includes('docs.google.com')) {
          const idMatch = finalUrl.match(/\/d\/([a-zA-Z0-9_-]+)/) || finalUrl.match(/id=([a-zA-Z0-9_-]+)/);
          if (idMatch) {
            const directUrl = `https://drive.google.com/uc?export=download&id=${idMatch[1]}`;
            downloaded = await downloadFile(directUrl, text + '.pdf', courseDir, cookieHeader) || downloaded;
          }
        } else if (finalUrl.includes('.pdf')) {
          downloaded = await downloadFile(finalUrl, text + '.pdf', courseDir, cookieHeader) || downloaded;
        }
      }

      if (!downloaded) {
        courseResults.push({ text, href, status: 'no_files' });
      } else {
        courseResults.push({ text, href, status: 'downloaded' });
      }
    } catch (err) {
      console.error(`    ERROR: ${err.message}`);
      courseResults.push({ text, href, status: 'error', error: err.message });
    } finally {
      try { await tab.close(); } catch { /* tab already closed or browser crashed */ }
    }

    // Check if browser is still alive, reconnect if needed
    try {
      await page.evaluate(() => true);
    } catch {
      console.log('\n  Browser connection lost, relaunching...');
      try { await browser.close(); } catch { /* already dead */ }
      browser = await puppeteer.launch({ headless: false });
      const newPage = await browser.newPage();
      await newPage.setViewport({ width: 1280, height: 900 });

      // Re-login
      await newPage.goto(LOGIN_URL, { waitUntil: 'networkidle2' });
      await newPage.waitForSelector('input[name="email"]', { timeout: 15000 });
      await newPage.type('input[name="email"]', LMS_EMAIL);
      await newPage.type('input[name="password"]', LMS_PASSWORD);
      await Promise.all([
        newPage.waitForNavigation({ waitUntil: 'networkidle2', timeout: 30000 }),
        newPage.click('button.chakra-button'),
      ]);

      const newCookies = await newPage.cookies();
      cookieHeader = newCookies.map(c => `${c.name}=${c.value}`).join('; ');
      page = newPage;
      console.log('  Relaunched and re-authenticated!');
    }
  }

  // Course summary
  const dl = courseResults.filter(r => r.status === 'downloaded').length;
  const skip = courseResults.filter(r => r.status === 'no_files').length;
  const err = courseResults.filter(r => r.status === 'error').length;
  console.log(`\n  Summary: ${dl} downloaded, ${skip} skipped, ${err} errors`);

  allResults[course.name] = { id: course.id, results: courseResults };
}

// --- Final summary ---
console.log(`\n\n${'='.repeat(60)}`);
console.log('FINAL SUMMARY');
console.log(`${'='.repeat(60)}\n`);

let totalDownloaded = 0;
let totalSkipped = 0;
let totalErrors = 0;

for (const [name, data] of Object.entries(allResults)) {
  const dl = data.results.filter(r => r.status === 'downloaded').length;
  const skip = data.results.filter(r => r.status === 'no_files').length;
  const err = data.results.filter(r => r.status === 'error').length;
  totalDownloaded += dl;
  totalSkipped += skip;
  totalErrors += err;
  console.log(`${name}: ${dl} PDFs downloaded, ${skip} skipped, ${err} errors`);
}

console.log(`\nTOTAL: ${totalDownloaded} PDFs downloaded, ${totalSkipped} skipped, ${totalErrors} errors`);

writeFileSync('output/all-results.json', JSON.stringify(allResults, null, 2), 'utf-8');
console.log('Results saved to output/all-results.json');

await browser.close();
console.log('\nDone!');
