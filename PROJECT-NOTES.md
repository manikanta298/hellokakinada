# Hello Kakinada 2.0: project notes

As of 26 December 2026. Give this file (or this repository) to anyone, or to a new Claude chat, to continue the work.

**This file never holds secrets.** No passwords, keys, tokens, codes, personal numbers or account logins, now or later. They live only in Hostinger, Vercel, Expo and the provider accounts.

## What it is

A local platform for Kakinada District: jobs, houses for rent, property for sale, shops, services, classifieds, events and job seekers. It replaces a WordPress and HivePress site at hellokakinada.in. Website, admin panel and app share one backend and one database.

| Folder | What it is |
|---|---|
| `backend` | API (Express, TypeScript, Prisma, MySQL) and background work |
| `frontend` | Public website and user dashboards (Next.js) |
| `admin` | Staff panel (Next.js) |
| `app` | Android and iPhone app (Expo, React Native) |

## Owner's rules

- Do not change the live WordPress site, or do anything that cannot be undone, without the owner's approval.
- Keep working code and business logic. No invented dashboard data.
- Call an outside service connected only after a real check.
- WhatsApp only through Meta's official API, and only to people who agreed.
- Keys stay in environment variables, never in code or chat.
- During development, use the free Hostinger test addresses. Do not link the real domain yet.

## Business rules

**Accounts**
- One account can hold several roles (student, job seeker, business owner, property owner and others).
- Mobile number is always required. The final rule is that it is proven by SMS code.
- Until DLT is approved, the owner chose email codes: mobile and email are both required, the code goes to the email, and the mobile is stored as not verified.
- To move to SMS: set the MSG91 values and `OTP_PROVIDER=msg91`, then restart. People who joined by email prove their number once, at their next sign-in. A number proven by SMS beats the same number only typed by someone else.
- A code lasts 5 minutes and allows 5 tries. Limits: 5 codes an hour and 10 a day per person.
- Staff need a password and a code at every sign-in.

**Listings**
- States: draft, pending, changes requested, published, rejected, suspended, expired, archived. Staff approve before a listing is public.
- Days online: business and service 365, job 30, sale 90, rent 45, classified 30, job seeker 60. An event ends with its date.
- Phone numbers show after a tap.

**Plans and ads** (editable in admin)
- Free ₹0 for 365 days, Premium ₹299 for 30 days, Business Plus ₹599 for 30 days.
- Popup ad ₹99 a day, homepage banner ₹149 a day, both together ₹2,499 a month.
- A reminder goes out 7 days before a plan ends. Refunds are off until the owner decides.

**Enquiries**
- Each enquiry goes to the listing's owner and can be copied to a Google Sheet. It is marked forwarded only when Google confirms it.
- A repeat within 60 seconds counts once. Personal details are erased after 365 days.

**WhatsApp**
- Five topics, all off until the person turns each one on: jobs, business offers, government awareness, local events, emergencies.
- STOP ends everything. No sending from 9 pm to 9 am. At most 2 campaign messages a week per person.
- A number that is not verified gets nothing.

**Staff roles**: Owner, Moderator, Finance, Campaign manager.

## Where it stands

| Part | State |
|---|---|
| Backend and MySQL | Live on a Hostinger test address; tables made automatically |
| Website | Live on a Hostinger test address |
| Email codes | Built and tested here; not yet proven with a real email |
| Admin panel | Live on a Hostinger test address |
| App | Built; no installable file made, not tried on a phone |
| GitHub automatic deployment | Working: a push to `main` updates backend, website and admin |

94 backend tests pass. Requirement by requirement: `CHECKLIST.md`.

## Next steps

1. Set `WEB_URL` on the backend to the website's address. Until then, registering on the website fails.
2. Register with a real email and see whether the code reaches the inbox.
3. Put the code in a repository Hostinger can see, and link backend and website to it.
4. Done: the API sends notifications itself; the cron job only keeps it awake.
5. Deploy the admin panel and set `ADMIN_URL`.
6. DLT registration, then SMS codes.
7. Razorpay, photo storage, Google Sheet, WhatsApp, Google sign-in.
8. Import a copy of the WordPress data, and check the old addresses.
9. Build the app and try it on real phones.
10. Before launch: new values for `APP_SECRET` and `CRON_SECRET`, a larger email plan, a private repository, a full backup. Then link the real domain, with the owner's approval.

## Learned the hard way

- Hostinger loads the start file with `require()`, so it must not use a top-level `await`.
- On Hostinger the application type is Express for the website too, with entry file `server.js`.
- In production the backend stops if a key is missing. The runtime log names it.
- The running backend must not need a compiler. Hostinger can stop extra processes, and then the API fails with “The service was stopped”. `npm run build` therefore puts plain JavaScript in `backend/dist`.
- Hostinger stops an unused app after 5 minutes and starts it on the next visit. That is normal.
- `Not found` at the API's main address is normal. Check `/health`.
- Changing a `NEXT_PUBLIC_` value needs a rebuild.

## Design (27 Dec 2026)
The look follows the owner's own Lovable design (HelloKakinada): blue header with rounded bottom, round tinted category icons, photo cards with a heart, white bottom bar with a raised Post button. Font: Poppins, with Anek Telugu for Telugu letters. No hand-drawn pictures. Icons are Phosphor (MIT), made by design/art.py. The hero photo (Kakinada port, Arunk336, CC BY-SA 4.0) needs the credit kept in the website footer.

## Old website import
Code: `backend/src/lib/wpimport.ts` (the copy itself), `backend/src/modules/oldsite.ts` (admin routes), `admin/app/old-site`. Off until the owner sets `WP_ROOT` or `WP_DATABASE_URL`. Reads WordPress in read-only sessions only. Tested on a mock WordPress database, not yet proven on the real one.

## Change notes of 28 December 2026 (done, tested here)
- **Uploads:** `backend/src/modules/media.ts` takes several files at once: JPG, PNG, WebP, HEIC, MP4, MOV. Name, type and content are all checked. Sizes are under Settings, counts on each plan. Videos sit in the same storage as photos. `videoKeepDays` (0 = keep) deletes older videos when the owner sets it.
- **Resumes:** in the database table `Resume`, never at a public address. Only the listing's owner and staff who may see leads can download. Erased with the lead's personal details.
- **HK Diaries:** `backend/src/modules/diaries.ts`, `/diaries/` on the website, a tab in the app, HK Diaries in the admin panel. Permission `diaries.write`. Visitors cannot post; they are asked to write to the support email in Settings.
- **Listings typed in by staff:** `backend/src/modules/admin-listings.ts`, Add Listing and Add an event in the admin panel. Drafts may have gaps, publishing may not.
- **Asked for next, not started, each needs the owner's go-ahead:** a cleaner white design like Vizag Forever with a few light 3D effects and no lag (home page sample first), and a chat helper without outside AI (scripted answers, search of our listings, WhatsApp for some topics, email for what it cannot answer).


## Banners and Media Gallery (28 Dec 2026)
- **Banners:** `backend/src/modules/banners.ts`, Admin → Website Management → Banner Management, `frontend/components/hero.tsx` behind the search box. One picture each for desktop, tablet and mobile; a missing size uses the nearest one, and the whole picture is always shown. Order, dates, on/off, optional slider (`banner` setting). Paid banners stay under Ads. Permission `banners.write`.
- **Media Gallery:** `backend/src/modules/gallery.ts`. Lists every record in `Media` and `Resume`; "Check now" compares with the storage itself. Reading needs `media.read`, deleting `media.delete`, resumes also `leads.read`. A file in use needs a second yes; files in ads and content pages must be replaced there first. The job `media.remove` retries a failed removal.
- **Uploader:** stored for every new upload (`uploaderId`, `uploadedAs`, `originalName`). `Media.ownerId` moves with the listing, so older files show an uploader only where records prove it; the rest say "Unknown uploader". Never guess.

## Homepage (29 Dec 2026)
- The owner tried a new design (large icon cards, motion, sections run from the admin panel) and went back to the earlier homepage the same day. Only one thing stays from it: the banner picture stands behind the search (`frontend/components/hero.tsx`). The trial is in git history, commit ea9b59e. Do not bring it back unless he asks.
- The app is to be left as it is: changes go to the website only, unless the owner asks.

## IDs, Recycle Bin, messages, resumes, diaries (29 Dec 2026)
- **IDs:** each item has a number of its own (`no`), shown with a prefix from `backend/src/lib/code.ts`: JOB, LST, APP, ENQ, DRY, PG, BNR, USR, AD, REV. Never reused. Admin has “Find by ID” on every page.
- **Recycle Bin:** `backend/src/modules/bin.ts`. Listings, diary posts, pages and banners. A listing in the bin is ARCHIVED with `deletedAt` set and remembers its old status in `binFrom`. Owners restore what they deleted themselves; staff see everything. Erasing needs `bin.delete` and is refused for listings with payment records. Nothing is erased by itself. Media Gallery deletion stays final, with its own warning.
- **Messages:** `backend/src/modules/chats.ts` and `frontend/components/chat.tsx`. One conversation per member and listing. Text, photos (5 MB, rewritten without hidden data) and resumes (PDF, DOC, DOCX, 1 MB). No GIF, voice, video or stickers: the owner does not want them. Files are in the database and only the two members can open them. A signed-in applicant's job application starts a conversation. The page asks for news every 5 seconds.
- `/me/messages` is the older form for the app and must keep working: the app is not to be changed.
- **Diaries:** the website shows one feed without categories or Trending. The API still sends categories, because the app uses them.

## Phone alerts (28 Dec 2026)
- The owner wants alerts in the phone's notification bar, not in the mailbox. The app connects the phone by itself after sign-in and at every start (`app/lib/push.ts`, channel `alerts`, high importance). Email goes only to people without the app, when the phone could not be reached, and for payments (`backend/src/lib/notify.ts`). Signing out disconnects the phone.
- A phone belongs to the account signed in on it. Staff messages go to the staff account.

## Security and load balancing (28 Dec 2026)
- **Guard:** `backend/src/lib/guard.ts` runs before everything: shut-out addresses, attack-tool addresses, 3,000 requests a minute per address, “Visitors can only look”. What was tried is in `SecurityEvent`, addresses in `BlockedIp`. Alerts go by email and in the panel to staff with `audit.read`.
- **Security page** in the admin panel: last 24 hours, staff signed in, sign out all staff, visitors can only look, shut out an address.
- `security.autoBlock` is on. Checked on the live host on 28 Dec 2026: `/v1/my-address` gives a visitor's real address with `TRUST_PROXY=1`. Check again after any move or Cloudflare.
- `/server-address/` on the website lets the API learn the website's own address, so it never limits it.
- The admin panel signs out after 2 hours without use. A sign-in from a new device is told by email. Common passwords are refused.
- `/docs` and `/v1/openapi.json` are closed in production unless `API_DOCS=1`.
- Moving and several copies: `docs/MOVE.md`, `deploy/`.
- **Shop claims** (28 Dec 2026): `backend/src/modules/claims.ts`. A business or service listing that belongs to a staff account shows “Is this your business?”. A member asks, staff decide under Shop claims, and the listing with its photos moves to the member. Never automatic: a matching number is only a hint while codes go by email.

## Play Store preparation (28 Dec 2026)
- **Block and report a member:** `backend/src/modules/safety.ts`, shown on conversations, public profiles and app listings. A block stops messages and signed-in enquiries both ways and hides the member's listings from the blocker in lists that are read while signed in (the app). Reports reach staff under Reviews and reports.
- **Terms:** nobody can register without `terms: true`; the day is kept in `User.termsAcceptedAt`. App builds up to 7 cannot register new members any more.
- **Account deletion** now also removes messages sent, uploaded photos and videos, saved searches, claims and blocks, and the profile address. Public page: `/delete-account/` (the link for the Data safety form).
- **The app never links to paid plans.** Terms, privacy and contact open inside the app (`app/app/page/[slug].tsx`), from the admin panel's pages `terms-conditions` and `privacy-policy`.
- Decisions: the owner's own personal Play account (12 testers for 14 days), one Gmail for Play, Firebase and Expo. App ID `in.hellokakinada.app`.
- Still needed: owner's approval of the privacy and terms drafts, support phone and email, Firebase project, demo login for Google's reviewers, removal of sample listings, `api.hellokakinada.in` (needs his OK).
- **App opening:** the owner's logo animation (`app/assets/intro.mp4`, his 6 s file cut to 3.3 s without sound) plays on a fresh start (`app/components/intro.tsx`). The system splash is plain white so that the icon does not flash first. In the next app build.
- **Sizes:** `e2e/sizes.py` opens every main page of the website, admin panel and app from 320 to 1920 px wide. Run it after every change of design; it must say 0 problems.
- **Play Console (seen 28 Dec 2026):** the owner's old developer account was closed by Google on 8 Nov 2026 because it was not used. A new account and a new $25 fee are needed. His Google account has five older Firebase projects; use a new one called Hello Kakinada.
- **Firebase (28 Dec 2026):** project `hello-kakinada-7de6b` (free plan, analytics off) in the owner's Google account, Android app `in.hellokakinada.app`, Google sign-in on. The SHA-1 of Expo's signing key is added. `google-services.json` is on expo.dev as the text variable `GOOGLE_SERVICES_JSON` (preview and production); `app/app.config.ts` writes it to a file while building, and git ignores that file. Still to do: the FCM V1 key into Expo by the owner; then a new build. After the Play Store upload, add Play's own signing SHA-1 as well.
- **New design of the screens:** the owner wants to see and choose example screens himself first. Do not start until he says so (28 Dec 2026, 15:55).
- **Server address (28 Dec 2026, 16:15):** the owner connected `api.hellokakinada.in` to the backend site in hPanel. The old address (bold-mediumseagreen…) no longer answers. `API_URL`, the website's and the admin's API address and both app profiles now use the new name. Sign-in cookies are `SameSite=Lax`, so the website and the admin sit under the same name too: `new.hellokakinada.in` and `admin.hellokakinada.in`, connected by the owner the same day (`WEB_URL`, `ADMIN_URL`, `NEXT_PUBLIC_SITE_URL` changed). The bare `hellokakinada.in` is still the live WordPress site; the owner plans the launch for 1 January 2027. After a domain change in hPanel a site answers 503 until it is built again. The app uses tokens and is not affected.
- **Google sign-in on the website (28 Dec 2026):** `NEXT_PUBLIC_GOOGLE_CLIENT_ID` is set on `new.hellokakinada.in`, and that address is an allowed JavaScript origin of the web client in Google Cloud. At launch add `https://hellokakinada.in` (and www) there too.
- **Hostinger:** changing variables and building at the same moment can leave a site on 503 or hanging. Use `hosting_nodejs_restart-application` after the build, then open the site to check.
- **Phone alerts:** the app asks for permission only at Account, Notifications, "Turn on phone alerts".
- **Phone alerts (28 Dec 2026, evening):** nothing had been sent since the start, because Hostinger had no cron job and no worker, so every notification, email alert and WhatsApp job waited. Now the API does the background work itself (`workInside` in `backend/src/jobs.ts`, off with `JOBS_IN_API=0` where a separate worker runs). Hostinger stops an app after 5 minutes without a visit, so a cron job on the account opens `/health` every minute. Turning alerts on sends one message at once; refusals by Google are logged as `[push] not delivered`.
- Staff sign-in codes have their own daily limit (30), so testing all day no longer locks the admin out.
- **App updates (28 Dec 2026, asked for by the owner):** from build 10 on, a push that changes `app/` goes to the test app by itself (`.eas/workflows/update-test-app.yml`, channel `preview`). `update-everyone.yml` (channel `production`) is started by hand after looking at the test app; at the launch check its addresses. The mark `runtimeVersion` changes by itself with the libraries, plugins and permissions in `app.config.ts`: then a new APK/AAB is needed.
- Admin, Settings, "Mobile app versions": newest build (a reminder that can be closed) and oldest build that still works (blocks older ones). Raise them only after the store really offers that build. The server must keep working with older apps: add fields, do not remove or rename them.
- **Notices (29 Dec 2026, the owner's rule):** nothing goes by email except payment receipts (`MAILED` in `backend/src/lib/notify.ts`) and sign-in codes. Notices go to the bell and to phones with the app. A new job is told to every member once (`backend/src/modules/announce.ts`, looked at every minute; several jobs at once make one notice); members can switch it off.
- **App (29 Dec 2026, asked for by the owner):** the same as the website now: IDs, messages for each listing with photos and resumes, resume cards, Recycle Bin, one feed of diaries. The bell screen follows a picture he sent (app only; the website's bell page stays). A yellow card shows when alerts are off on a phone; the app reports the reason to the server log as `[push] phone not connected`. Account shows the build number at the bottom. `e2e/chats_app.py` checks all this in the web preview.
- **App navigation bar (31 Dec 2026, the owner's wish):** light glass, keys that go down when pressed, and only blue: no yellow in the bar (`app/components/tab-bar.tsx`). Real blur would need `expo-blur` and a new APK.
- **Notices, wider (31 Dec 2026, the owner's wish):** every new listing of any kind and every diary post is told to all members (bell and phone); jobs and the rest are two separate switches. Staff are told at once when something waits for approval or a review comes in, with a link into the admin panel. The app asks for the phone's permission right after the first opening (build 11 on). At every start the API logs a short report: phones connected, how the last alerts ended, sign-in codes sent (no names). Security warnings to staff still go by email too (`guard.ts`).
- **Mail and the website bell (31 Dec 2026):** security warnings go to the phone; by mail only for real danger and only to staff without a connected phone. The website's bell also shows on computers for signed-in members, with a number, and looks for news every 30 seconds.
- **Phones without an account (31 Dec 2026, the owner's wish, like a music app):** every phone with the app hears of new posts, signed in or not (`GuestPhone`, `POST /push-tokens`, job `push.guests`). Personal notices need an account.
- **Sign in to open a post (31 Dec 2026, the owner's wish):** website and app show visitors only the picture, name, place and price of a listing; the rest opens after signing in, which returns to the same post. Switch: Admin, Settings, Website notice and contact, “People must sign in to open a post” (`site.loginToOpen`, on by default). Home, lists and diaries stay open. It is a step in the screens, not a lock on the API. Job pages behind a sign-in may drop out of Google's job results. Test: `e2e/wall.py`.
- **Security check (1 Jan 2027):** ownership checks, keys, server validation, SQL, rate limits and password storage were gone through. One gap closed: with `site.loginToOpen` on, phone and WhatsApp numbers are refused to visitors by the API too, not only hidden on the screen.

## 2 January 2027: change list, first part
- Done: member picture (`/me/photo`, `User.avatarKey`, files under `faces/`), blue tick given only by staff (`User.verifiedAt`, admin → Users), member page (`/vendor/[slug]` on website and app; visitors get 404 until something is posted), "Listed by" with picture on listings, "HK Diaries" is now "Diaries", credit and contact on a Diaries post, WhatsApp share with title, text and link (WhatsApp takes the picture from the page), sent/delivered/read ticks (`Message.deliveredAt`), sender's picture in notices, others say "HelloKakinada".
- The owner asked to leave posts open to everyone for now: `site.loginToOpen` is off (default and migration `20270102211000_open_posts`). Switch: admin → Settings. Numbers on posters stay as they are for now.
- Still to do: message sounds with mute, Telugu/English switch beside the bell, location (Kakinada and East Godavari districts, each person sees posts near their own place first), typo-tolerant search on our own server. Location and sounds need one new build.
- Checks: `backend/test/faces.test.ts`, `e2e/faces.py`.
- **Telugu / English (2 January 2027):** the switch sits beside the bell (website header, app Home and Account), is kept on the device, and shows only the other language on narrow phones. Words: `lib/te.ts` and `lib/tr.ts`, the same files in `frontend` and `app`; add a line there for every new English text. Website: `components/lang.tsx` changes the words in the browser; the app's `T`, `Btn`, `Input` and `Select` do it themselves. What members write is marked `translate="no"` (website) or `raw` (app) and is never changed. Still English: push alerts at the top of the phone, mails, legal pages and the consent wording (it must match what is recorded). Check: `e2e/lang.py`.
- **Near first (2 January 2027):** 43 mandals of Kakinada and East Godavari districts with rough town centres (`backend/src/lib/places.ts`, `Location.lat/lng`). `near=<place>` on `/listings` puts the same town first, then up to 12, 30 and 55 km, then the rest; featured and newest inside each step. The person presses the pin line (website home and lists, app Home and Search) and uses the phone's approximate position or picks a town. The position is compared on the device and never sent; only the town's name is kept (cookie `hk_place`, in the app AsyncStorage), and for a signed-in member also as the profile's area. Notices still go to everyone; a single new post in the member's own town says "near you". For the Play data safety form: approximate location is used on the device only, not collected.
- **Search (2 January 2027):** own server, no outside service (`backend/src/lib/find.ts`): words in memory, rebuilt when a listing changes, forgives small spelling slips, knows common Telugu words, says "Showing results for …", suggestions at `/listings/suggest`. A search engine such as Elasticsearch is worth its cost only with tens of thousands of listings.
- **Message sounds (2 January 2027):** typing and sending (`lib/sound.ts`, `sounds/*.wav`, made by us). Off switch in the conversation's menu and, in the app, in Alert settings. In the app they are silent when the phone is on silent or vibrate.
- `expo-location` and `expo-audio` need app build 12 or newer. Checks: `backend/test/find.test.ts`, `e2e/near.py`.
- **Newest test app:** build 12 (2 January 2027), runtime `2.0.0-42afca3d40`. Builds 10 and 11 get no more updates.
