# Client website: turning it on

Parts A and B are yours, about 20 minutes. Part C is Claude's. Never paste a password or a key starting with `sb_secret_` into a chat.
Each dashboard link below asks which project you mean if you have more than one.

## A. The Supabase account (free)
1. Open https://supabase.com/dashboard and press **Sign up**. "Continue with GitHub" is quickest.
2. If it asks for an organization: any name, type Personal, plan **Free**, **Create organization**.
3. Press **New project**. Name: `floy-client`. Database password: press **Generate a password** and save it in your password manager. Region: **Southeast Asia (Singapore)**. Press **Create new project** and wait about 2 minutes.
4. Open https://supabase.com/dashboard/project/_?showConnect=true. Copy the **Project URL** (`https://....supabase.co`) and the **publishable key** (`sb_publishable_...`). Both are safe to share. Send them to Claude.
5. Open https://supabase.com/dashboard/project/_/sql/new. Paste everything in `supabase/setup.sql`. Press **Run**. It should say "Success. No rows returned".

## B. Emails and safety
1. **No strangers.** Open https://supabase.com/dashboard/project/_/auth/providers. Turn **Allow new users to sign up** off. Press **Save**.
2. **Where links may lead.** Open https://supabase.com/dashboard/project/_/auth/url-configuration. Site URL: the website's address from Claude. Under Redirect URLs press **Add URL**, enter the same address with `**` on the end, save.
3. **Gmail password for the emails.** Supabase's own emails only reach your team, 2 an hour, so clients would get nothing. Your Google account needs 2-Step Verification on. Open https://myaccount.google.com/apppasswords, name it `Floy client site`, press **Create**, copy the 16 letters.
4. Open https://supabase.com/dashboard/project/_/auth/smtp. Turn **Enable custom SMTP** on. Sender email: your Gmail. Sender name: `Taiyi`. Host: `smtp.gmail.com`. Port: `465`. Username: your Gmail. Password: the 16 letters. Press **Save**.
5. Open https://supabase.com/dashboard/project/_/auth/templates. Pick **Magic link**. Subject: `Your sign-in link`. Replace the body with everything in `supabase/email.html`. Press **Save**.

## Add a client (you first, as a test)
1. https://supabase.com/dashboard/project/_/auth/users > **Add user** > **Create new user**. Type the email and any long random password (it is never used), tick **Auto Confirm User**, press **Create user**.
2. In the SQL Editor, paste `supabase/add-client.sql`, change the four values, **Run**.
3. Their link is the website's address with `?c=` and the short name on the end.

## C. Claude's part
Put the two values in `site/config.js`, put the site online (ask first: the code becomes public, client data does not), then one real sign-in on a phone.

## Good to know
- A free project that nobody uses for about a week is paused until you press Restore. Fine for testing; with real clients, open it weekly or pay for the plan.
- `pictures` shows to anyone with the link, so only stills of videos already posted go there.
- Try every screen with no account: `node test/serve.mjs`, then http://localhost:3190/?c=demo and demo@example.com.

## Pictures
Supabase > Storage has two buckets. Each client gets a folder named like the end of their link.
- **stills**: the moving covers on the sign-in page. Anyone can see these, so only videos already posted. Clean frames without captions look best; three or more make them move.
- **private**: pictures of finished videos on Home. Only that client can see them.

`supabase/sample-home.sql` fills a test client's Home with made-up videos. It deletes that client's videos first, so never run it on a real client.

## Send a script
The page's details sit in the client's own folder (`Floy/client-site/idea-<no>.json`), never here: this repo is public.
1. Approve the script in Floy, with Google Drive connected.
2. `node tools/send-script.mjs <page.json> [email]` writes the .sql beside it. The email is only for a new client.
3. Paste it into the SQL Editor, Run. The first time, run `supabase/setup.sql` again before it.
When the clips are in, change the video's `stage` to `editing` in Table Editor > topics.

## Voice notes
1. Run all of `supabase/setup.sql` again in the SQL Editor, before the new site goes online.
2. In Floy, open Ideas > Voice notes and follow "Connect the client website". The secret key stays in Floy on that computer.
Recordings sit in the private **voice** bucket. Floy copies each one to the client's `Floy/talk` folder; the online copy stays until you delete it.
