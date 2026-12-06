# learnOVA

Online courses, level tests and referrals. Frontend is in `public/`, backend is `server.js` (Node 18+, no npm install needed).

## Run locally
    node server.js        # open http://localhost:3000

## Deploy
- **Render / Railway / Fly.io:** create a Web Service from this folder (or its Git repo). Start command: `node server.js`. The platform sets `PORT`.
- **VPS:** copy the folder, run `node server.js` under pm2 or systemd, put Nginx or Caddy in front for HTTPS.
- **Docker:** `docker build -t learnova . && docker run -p 3000:3000 -v learnova-data:/app/data learnova`

## Environment variables
- `PORT` (default 3000)
- `DATA_FILE` (default `data/db.json`). Put this on a persistent disk or volume, or data is lost on redeploy.
- `ADMIN_EMAIL` the account allowed to read mentorship booking requests.

## What it does
Email and password accounts (scrypt hashed), per-user saved purchases, progress and topics, referral codes ($1 when a referred friend buys a course, one code per person, no self-referral), and mentorship booking requests.

## Before real launch
- Payments are simulated (wallet balance). Add Stripe, Paystack or Flutterwave and verify payments on the server.
- Wallet balance and course ownership are still saved from the client, so move them to server-side checks once real money is involved.
- Swap the JSON file for a real database (SQLite or Postgres) as traffic grows, and add HTTPS, password reset and rate limiting.

## Admin page
Open `/admin.html` and sign in with the account whose email equals `ADMIN_EMAIL` (create it first by signing up in the app). It shows learners, purchases, referrals and booking requests, and lets you approve practicals or request a revision with feedback. A revision request unlocks that topic again for the learner, and learners see your feedback inside the practical.

## Wallet, deposits and buying courses
Courses cannot be paid for directly. Learners buy from a **wallet** that is topped up by deposits:
1. **Deposit** (the + button on Home): the learner picks a merchant, enters an amount and gets a deposit code. They send the money to that merchant (using the merchant's payment info) and enter their payment reference.
2. The deposit appears on `/admin.html` under **Deposits**, with the merchant's name and the reference. After you confirm the merchant received the money, press **Approve and credit wallet** (or **Reject**).
3. The wallet is credited and the learner buys courses from the cart. The server checks the balance and unlocks the course, so nothing can be bought without funds.
Wallet balance = approved deposits + referral earnings - purchases - cash outs. Only referral earnings can be cashed out. Set `MIN_DEPOSIT` (default 2) for the smallest deposit. Merchants are set up as described below. Course prices live in `PRICES` at the top of `server.js` and must match the app.

## Password reset
On the Learners tab, press **Make password reset code** and send the 6 digit code to the learner. On the sign-in screen they tap **Forgot password** and enter email, code and a new password. Codes last 24 hours.

## Terms
`public/terms.html` is template text for terms and refunds. Edit it before launch.

## Learning features
Each topic shows reading time, a key takeaway and a notes box (saved to the learner's account). Each level has a progress bar and a downloadable worksheet (checklist, study notes, practical and reflection). Finished courses give a certificate that can be downloaded as a PNG. The Home screen resumes the learner's real course and progress.

## Portfolios and work board
**Portfolio:** after finishing all 4 levels of a course, a learner can build a portfolio in the **Work** tab (headline, bio, skills, projects, optional contact) and import their practicals as projects. When published it gets a public link, `/portfolio.html?u=<id>`, that anyone can open without signing in. Contact details are only shown if the learner chooses.
**Work board:** any signed-in account can post work or a job. Posts stay hidden until you approve them on `/admin.html` (**Jobs** tab). Learners apply with a message, which includes their portfolio link, and the business sees applicants under **Post work > Your posts**. The business contact is shown to a learner only after they apply. The **Talent** tab lists published portfolios for employers.
Course completion is read from the learner's saved progress, so for stricter proof, check practicals on the admin page.

## Verified badge
A course shows **Verified** on a learner's portfolio, the Talent list and job applications only when the learner finished it and you approved a practical at every one of its 4 levels. If a learner edits a practical after approval, its review is cleared and the badge disappears until you review it again. Run `npm test` to check this and other backend rules.

## Cash out through merchants
Withdrawals are handled by **merchants**, not by the admin. On `/admin.html` > **Learners**, press **Make merchant** on any account. That person opens `/merchant.html`, signs in, and sets the name learners will see plus how they pay (for example MTN MoMo, usually within an hour). Only merchants with a name are offered to learners.
When a learner cashes out they pick a merchant, and the request goes only to that merchant. The merchant sends the money themselves, then presses **I have sent the money** (or **Cannot pay this**, which returns the amount to the learner). The learner sees "Paid by <merchant>". The admin still sees every request on the **Payouts** tab.
Learners earn $1 for each friend who signs up with their code and buys a course (once per friend, however many courses they buy), counted on the server for codes the account really owns. `MIN_PAYOUT` (default 5) sets the smallest request. Trust matters here: choose merchants you know, because the app records approvals but cannot move money.

## Community
The **Community** tab is built around chat groups and people:
- **Groups:** group chats like a messaging app. There is an **Everyone** room for the whole school and one room for every course, open only to students who own that course. Messages refresh every 5 seconds while a chat is open. Enter sends a message, Shift+Enter adds a new line.
- **People:** opens on **Chats** (your direct conversations and your accountability partner). **Find people** shows students who opted in with **Show me to other students** and a goal, with people who share your courses and goals first. **Mentors** lists students who finished a course and switched on **I can mentor beginners**, plus anyone you mark with **Make professional mentor** on the admin Learners tab (they get a Professional badge). **Partners** lists students who want an accountability partner: a partner request is a chat message, and when the other student accepts, the two are paired and see each other's progress.
- **Live:** schedule weekly discussions on `/admin.html` under **Live** (title, date and time, host, https join link). Students RSVP, and a Join now button appears 10 minutes before the start. The video call itself happens on the link you provide (Zoom, Google Meet and so on).
Safety: every chat message and every person has a **Report** button. Reports appear on the admin **Reports** tab where you can remove the message or post, pause the user's community access or dismiss the report. Chatting is limited to 30 messages a minute per person. Chats are not end-to-end private: the admin can see reported messages. Review reports often, especially if students under 18 use the app.
The older Feed (posts, likes, replies) is still in the backend API, but the app now uses chat groups instead.

## Jobs and opportunities
Anyone with an account can post work on **Work > Post work** and choose a type: **Freelance**, **Remote jobs**, **Internships**, **Business opportunities** or **Paid projects**. Posts go live after you approve them on `/admin.html` > **Jobs**. Students filter the board by type and apply with a message and their portfolio link.

## Student marketplace
Students who finished all 4 levels of a course can list services in **Work > Sell** (title, description, category, price from $3 to $500, delivery days). Categories are Design, Video, Writing, Web, Marketing and Other. You approve listings on `/admin.html` > **Market** before they appear in **Work > Marketplace**.
Buying is protected by escrow: the price is taken from the buyer's wallet when they order and is held. The seller delivers (a message or link), then the buyer presses **Approve and pay** and the seller's wallet is credited the price minus the platform fee. If the seller declines, the buyer is refunded in full. If the buyer opens a dispute, it appears on `/admin.html` > **Market** and you choose **Release to seller** or **Refund buyer**. Buyers can rate completed work once, and ratings show on the listing. Sales earnings can be cashed out through a merchant like referral earnings.
Set `FEE_PCT` (default 10) for your platform fee. Delivered work is released to the seller automatically if the buyer does not approve or dispute it within `AUTO_RELEASE_DAYS` (default 3), so sellers are never left waiting. Disputed orders are never released automatically: they wait for you on the Market tab.

## Navigation
The bottom bar has Home, Courses, Work and Community. **Mentor** and **Cart** are in the profile menu at the top left. A small orange number on the avatar shows how many courses are in the cart.

## Interests and daily practice
After signing in for the first time, a learner picks the courses they are interested in (they can skip, and change this later from **Account > Profile > Change my interests**). Each day the Home screen shows **Today's practice**: 7 multiple-choice questions and 3 practical tasks taken from those courses (or from the courses the learner owns if they chose none). Questions only come from levels the learner has unlocked, the options are in a fixed order for the day, and the same set shows all day. Answering all 7 builds a day streak, and each practical answer (at least 30 characters) is saved to the learner's account. Nothing is sent to the phone: learners see the new questions when they open the app, and OVA reminds them on the Home screen.

## Wallet menu
The Deposit, Invite and Cash out options sit in a dropdown under the **Learning wallet** at the top right of Home, next to the profile menu on the left.

## Course fusion (22 courses became 15)
Similar courses were fused so each course is broader. Each fused course keeps 4 levels, and each level now has the first course's 5 items followed by the second course's 5 items (two practicals, 4 test questions):
- **Python and Bug Fixing** = Python for Beginners + Bug Fixing
- **Digital and Affiliate Marketing** = Digital Marketing + Affiliate Marketing
- **Trading and Crypto** = Trading for Beginners + Crypto
- **AI Tools and Prompt Engineering** = AI Tools Essentials + Prompt Engineering
- **Content Creation and Design** = Graphic Design with Canva + Content Creation
- **Selling Online and Network Marketing** = Selling Online + Network Marketing
- **Safety and Security** = Cyber Security + Health and Safety
Prices are between $8 and $20. On first start the server moves existing learners to the new courses automatically (`migrateMerge` in `server.js`): ownership, level progress (the better of the two), finished topics, notes, practical reports and reviews, interests and chat rooms. Learners who owned either old course now own the whole fused course, and levels they already passed stay passed. Retired courses can no longer be bought.

## Course pictures
Every course except Excel for Work has a cover picture in `public/img/c-*.jpg`, and fused courses show both pictures side by side. The same picture also appears at the top of the course screen. Some of these pictures carry other companies' names or logos (for example French Realm, Villaex Technologies and GRS Inc.) and one is a published book cover, so replace them with pictures you own or have a licence for before you launch publicly.

## Branding
The logo is `public/img/logo-white.png` (for dark backgrounds and the blue sign-in screen) and `logo-blue.png` (for the light theme), with `cap-white.png`, `cap-blue.png`, `icon.png` and `icon-180.png` (app icon) made from the same artwork. The logo sits in the middle of the Home header, on the sign-in screen and at the top of every certificate. The app colors are blue to match the logo: the main blue is `#0a78cc` (buttons and highlights) and the sky blue is `#33aefd` (accents). They are set in the `:root` variables at the top of `public/index.html`, with a separate set for light mode. OVA uses the same blues.

## Install as an app (PWA)
The referral page has a **Download app** button. It uses `public/manifest.webmanifest` and `public/sw.js`, so the site must be served over HTTPS (localhost also works) for the install prompt to appear. On iPhone, Safari has no install prompt, so the button shows the Add to Home Screen steps instead. Referral links look like `https://your-site/?ref=CODE` and pre-fill the friend code box.

## Email alerts (Resend)
You get an email when a user says they have sent money (deposit) and when a user requests a withdrawal (cash out).
Set these environment variables:
- `RESEND_API_KEY` : your Resend API key (starts with `re_`)
- `ADMIN_EMAIL` : the address that receives alerts (or set `NOTIFY_EMAIL` to use a different one)
- `MAIL_FROM` : optional, e.g. `learnOVA <alerts@yourdomain.com>`. Default is Resend's test sender `onboarding@resend.dev`, which can only email the address you signed up to Resend with.
Without `RESEND_API_KEY` the app runs normally and sends no emails.

Alert emails include an **Open admin page** button when `APP_URL` is set (Render sets `RENDER_EXTERNAL_URL` automatically, so it works there without extra setup).

## Course videos
Each course page has a **Watch and learn** section with YouTube videos. Tapping one opens a player inside the app, and **Back to course** returns the learner to where they were. Videos they open are marked **Watched** on that device. Thumbnails come from YouTube.
To change the videos, edit the `VID` list in `public/index.html` (course id, then pairs of `[YouTube video id, title]`). The video id is the part after `v=` in a YouTube link. Some owners switch off embedding, so each player also has an **Open on YouTube** link. The assistant is named **OVA**.

## Deeper courses
Every course now has 4 levels (Beginner, Intermediate, Advanced, Mastery) with 10 topics each, written in simple language, plus a practical and a test. The topics live in the `D` list in `public/index.html`. The newest ones are in the `MORE` list, which is added to the courses when the page loads.

## Classes (teachers and students)
In **Community**, the **Classes** tab lets any signed in user be a teacher:
- **Create a class** gives the teacher a 6 character code, such as `K7M 4QX`.
- Students tap **Join with a code**. Spaces, dashes and lowercase letters are fine.
- Each class has a **Board** (the teacher posts announcements and assignments with an optional due date), a class **Chat**, and for the teacher a **Students** page.
- Teachers can remove students, close a class to new students, make a new code (the old one stops working) or delete the class. Students can leave. A teacher can run up to 10 classes and a class holds up to 200 students.
- Class chat messages have a **Report** button. Reports reach the admin page with the other reports.
