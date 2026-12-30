# Mom's Casserole (free Cloudflare version)

Website, orders, chat, owner page and Messenger alerts. Runs on Cloudflare Workers with a D1 database and KV photo storage.

## Put it online (browser only)
1. GitHub: upload everything in this folder to your **private** repository `moms-casserole`.
2. Cloudflare (https://dash.cloudflare.com): **Workers & Pages > Create application > GitHub**, choose the repository. Keep the name `moms-casserole` and click **Save and Deploy**.
3. Open the `workers.dev` address it gives you, plus `/admin.html`.
4. Type the setup code from `wrangler.jsonc` (SETUP_CODE) and choose your owner password. The code works only once.
5. Add prices in **Menu and photos**, then your QR and delivery fee in **Shop settings**.

Updating: upload the changed files to the same repository. Cloudflare publishes them by itself. Orders and photos stay.

## Messenger
Open the **Messenger** tab on the owner page.
1. At https://developers.facebook.com create an app with the use case **Engage with customers on Messenger from Meta**.
2. In its API settings, connect your page and generate a token. Copy the App secret from App settings > Basic. Paste both in the Messenger tab and click **Connect**.
3. Under **Configure webhooks**, paste the Callback URL and Verify token from the tab. Turn on **messages**.
4. Publish the app. Privacy link: your address + `/privacy.html`
5. From your own Messenger, send your page the `link ...` text, then click **Send me a test**.

Reply to an order message to chat with that customer, or use `/confirm` `/paid` `/cook` `/way` `/done` `/cancel`. Send `open` every morning so Facebook keeps sending alerts. People who receive orders need a role on the Meta app.

## Good to know
- Backups: Cloudflare can rewind the database up to 7 days (D1 > Time Travel). Also use **Shop settings > Download backup** every week.
- Forgot the owner password: in Cloudflare open the D1 database > Console, run `DELETE FROM settings WHERE k='pw'`, then use the setup code again.
- Always check your own GCash history before marking an order as paid.
