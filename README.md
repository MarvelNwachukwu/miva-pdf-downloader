# Miva PDF Downloader

## What is this?

If you're a Miva University student, you know the pain. Every course has dozens of PDFs spread across the LMS portal, and downloading them one by one takes forever. Click a course, scroll through the weeks, open each link, wait for the page to load, find the actual download button, save the file, go back, repeat. For one course alone, that could be 30+ files. Multiply that by all your courses and you've lost an entire afternoon.

This script does all of that for you. It opens a browser, logs into your Miva LMS account, goes through every course you're enrolled in, finds all the PDFs, and downloads them into folders on your computer. One folder per course.

I got tired of doing it manually, so I wrote this. Now I just run the script, go make tea, and come back to find everything already downloaded.


## What you'll need

1. **A computer** (Mac, Windows, or Linux)
2. **Node.js** installed (version 18 or newer). If you don't have it, go to [nodejs.org](https://nodejs.org) and download the one that says "LTS". Install it like any other app.
3. **Your Miva LMS login details** (the email and password you use to sign into lms.miva.university)


## How to set it up (one time only)

### Step 1: Download this project

Click the green **Code** button on this page and select **Download ZIP**. Unzip it somewhere you'll remember, like your Desktop.

Or if you know git:
```
git clone https://github.com/MarvelNwachukwu/miva-pdf-downloader.git
cd miva-pdf-downloader
```

### Step 2: Install the dependencies

Open your terminal (on Mac, search for "Terminal"; on Windows, search for "Command Prompt" or "PowerShell").

Navigate to the folder where you put the project. For example:
```
cd ~/Desktop/miva-pdf-downloader
```

Then run:
```
npm install
```

This downloads the tools the script needs. It only takes a minute.

### Step 3: Add your login details

In the project folder, you'll see a file called `.env.example`. Make a copy of it and rename the copy to `.env` (just `.env`, nothing else).

Open `.env` in any text editor (Notepad, TextEdit, VS Code, whatever you have) and fill in your details:

```
LMS_EMAIL=your.name@miva.edu.ng
LMS_PASSWORD=YourPasswordHere
```

Replace those with your actual email and password. Save the file.

Your password stays on your computer. It never gets uploaded anywhere.


## How to use it

### Download everything

Open your terminal, navigate to the project folder, and run:

```
npm run download
```

A Chrome browser will open up automatically. You'll see it log into your account, visit each course, and start downloading PDFs. Don't close this browser window while it's working.

When it's done, check the `downloads` folder inside the project. You'll find one folder for each course, and all the PDFs inside.

### Download specific courses only

If you only want certain courses, pass their IDs. You can find a course's ID in the URL when you visit it on the LMS. For example, if the URL is `lms.miva.university/course/view.php?id=75`, the ID is `75`.

```
node download.mjs 75 48 93
```

That would only download courses with IDs 75, 48, and 93.

### Re-running the script

The script is smart about re-runs. If a course folder already has PDFs in it, the script skips that course entirely. So you can run it again without worrying about downloading the same files twice.

If you want to re-download a specific course (maybe new material was added), just delete that course's folder from `downloads/` and run the script again.


## What it downloads

The script grabs PDFs from two types of Moodle resources:

- **File resources** (the ones with a document icon)
- **URL resources** (the ones with a link icon that point to PDFs)

It skips quizzes, assignments, forums, video links, and anything that isn't a downloadable file. If a resource page has a PDF embedded in it (which Miva's LMS does a lot), the script finds it and downloads it anyway.

The courses get processed in order: 300-level first, then 200-level, then 100-level.


## Troubleshooting

**"Missing LMS_EMAIL or LMS_PASSWORD in .env"**
You forgot to create the `.env` file, or the values are empty. Double-check that file.

**"Login failed. Check credentials."**
Your email or password is wrong. Try logging in manually on the LMS website to make sure they work.

**The browser crashes mid-download**
This happens sometimes with certain interactive course pages. The script will automatically relaunch the browser, log back in, and continue from where it left off. You don't need to do anything.

**Some courses show errors**
A few resources (especially SCORM interactive modules and live lesson links) time out because they're not actual downloadable files. This is normal. The script still gets everything that can be downloaded.

**"Could not find any courses"**
Make sure you're actually enrolled in courses on the LMS. Try logging in manually and checking your course list at `lms.miva.university/my/courses.php`.


## A note about your password

Your login credentials are stored only in the `.env` file on your own computer. That file is listed in `.gitignore`, which means it will never be uploaded to GitHub or shared with anyone, even if you push changes to this repo. Still, treat your `.env` file like you'd treat your password. Don't share it.


## Credits

Built by [Marvel](https://github.com/MarvelNwachukwu) because downloading 45 courses worth of PDFs by hand is not a reasonable way to spend a Saturday.
