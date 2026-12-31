# Hamzzy checkout

The production site is https://hamzzyacademy.com. The Academy uses its own Supabase project. Never point these functions at a storefront database.

## Activation

* Set CHECKOUT_CONTACT_PHONE on the server for both payment methods. It is a single shared placeholder following Active Store’s setup. Never use it for authentication, customer contact, order matching or proof of identity. The payment display name comes from the email prefix. The provider documents customer contact details and legal names for virtual accounts. Confirm acceptance of the shared contact and labels with the provider.

* Use production-only sensitive Vercel variables. The API bearer token is POCKETFI_API_TOKEN, the webhook signing secret is POCKETFI_SECRET and the merchant identifier is POCKETFI_BUSINESS_ID. Keep secrets out of Vite and local build output.
* ACADEMY_LEDGER_KEY is a separate random 32-byte key encoded as hex. Only the SHA-256 digest of the text is stored in the two payment table policies. Rotate both policies in a migration when rotating that key. No service role is required.
* Register https://hamzzyacademy.com/api/webhook for this business in the merchant dashboard. Confirm signature delivery, account mapping, card availability, final status and the gross amount with authorized test payments before opening sales. A successful GET only shows the endpoint is reachable.
* PAYMENTS_ENABLED=advance accepts public bookings before the private invite exists. Students see a notice before payment. Set CLASS_INVITE to the private Telegram invite and switch PAYMENTS_ENABLED to true for normal sales. Redeploy after changes. Previous paid students can return for the invite without paying again. To pause new sales, disable the flag and redeploy. Leave the invite and webhook configured so existing students can return and pending receipts can settle.
* Run npm run build and npm test. Set CHROME_CHANNEL to chrome to use installed Chrome. ACADEMY_URL can target production. The tests intercept browser sign-in and payments and use local fixtures for server tests.

## Academy reports

Apply the academy_admin migration to the Hamzzy project. The panel stays locked until the owner confirms an existing account. Verify control of the login separately because email registration does not verify ownership. Assign the confirmed auth user UUID to academy_private.administrator.account through a privileged database connection. Never store the identifier in the repository. Only one row is permitted. To transfer ownership, update that row after confirming the new account.

Sign in normally and open My account → Admin panel. Verify the link is absent for another student and that opening /admin/ directly returns that student to checkout. Check that a signed-out request cannot read reports. Search and pagination run in the database. Dates use Lagos time. Student filters use registration dates and transaction filters use receipt dates. Course revenue counts purchases at the amount charged, excluding the confirmed prelaunch test. Deposits include every confirmed receipt. The panel does not track membership in the external class.

## Reconciliation

Use the authenticated student UUID to look up academy_orders and academy_receipts. Bank receipts match only the assigned account number, never a sender name or email. The checkout checks stored card IDs server-side. Each unique verified receipt adds the gross amount in kobo once. The database locks the student's order and applies the first course purchase at 3,000,000 kobo automatically. Future price changes must update the database threshold, the outstanding balance calculation in academy_private.report and coursePriceNGN together. Existing purchases retain the amount actually spent.

Reconcile deposited_kobo against the sum of the student's receipt amounts. Wallet balance is deposited_kobo minus paid_kobo. A positive paid_kobo grants access. Excess and subsequent payments remain in the wallet. There is no withdrawal or auto-refund flow. A pending card link with a different amount must not be offered again. If already open, its eventual confirmed payment still counts as a credit. Do not ask a student to pay twice.

If creation times out after a provider request, the reservation stays in place. Reconcile with the merchant dashboard before changing it. A shared Telegram invite can be forwarded after a student sees it. Rotate a leaked invite in Telegram and update the production variable.
