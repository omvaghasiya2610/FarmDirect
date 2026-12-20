# FarmDirect — Farmer-to-Customer Marketplace

FarmDirect is a full-stack marketplace connecting local farmers directly with home buyers and restaurants—eliminating middlemen so farmers keep fair harvest income while buyers receive fresh, traceable produce.

---

## Tech Stack

- **Frontend:** React 18 (Vite), Tailwind CSS, React Router v6, Recharts, Lucide React
- **Backend:** Node.js, Express REST API, express-validator, Helmet, Morgan
- **Database:** MongoDB with Mongoose (includes automatic `mongodb-memory-server` fallback for zero-config local development)
- **Authentication:** JWT + bcryptjs with role-based access (`farmer`, `customer`, `restaurant`, `admin`)
- **Payments:** Razorpay Test Mode (UPI, Cards, Netbanking + server-side HMAC-SHA256 verification) & Cash on Delivery
- **Notifications:** Swappable WhatsApp Notification Service powered by Twilio WhatsApp Sandbox with retries and MongoDB `notifications` audit log

---

## Core Features

1. **Role-Based Authentication:** Tailored registration and access guards for Farmers (with `FarmerProfile`), Customers, Restaurants (with business details), and Admins.
2. **Product Listings & Marketplace:** Full CRUD for farmers (`vegetables`, `fruits`, `grains`, `kg`/`quintal`/`dozen`, stock, harvest date, organic flag, tiered bulk discounts) plus search, category/organic filtering, and freshness/price/Haversine-distance sorting.
3. **Cart, Checkout & Delivery Scheduling:** Multi-farmer cart splitting, atomic inventory decrement, delivery date/time slot picker, 5-stage order tracking (`Placed → Confirmed → Packed → Out for Delivery → Delivered`), and post-delivery reviews.
4. **Payments:** Razorpay test-mode integration (with local test sandbox fallback when API keys are placeholders), constant-time server signature verification, payment status tracking (`pending` / `paid` / `failed` / `refunded`), and per-order platform commission & farmer payout accounting.
5. **Automatic WhatsApp Messages:** Dispatched on order creation and every status change, logged in the `notifications` collection with 3-attempt retry and non-blocking error isolation.
6. **Restaurant Bulk Orders:** Wholesale quote requests with recurring options (`none` / `weekly` / `monthly`), tiered bulk discounts, farmer accept/reject/counter-offer workflow, and direct conversion into orders.
7. **Farmer Analytics Dashboard:** KPI summary cards, 6-month sales & earnings trend (`AreaChart`), category split (`PieChart`), top-selling products (`BarChart`), inline order actions, low-stock alerts, and payout history.
8. **Admin Control Center:** Farmer verification approvals/rejections, platform-wide order monitoring, commission tracking, and user suspension/activation.

---

## Folder Structure

```
FARM/
├── server/
│   ├── config/db.js               # MongoDB connection & dev in-memory fallback
│   ├── controllers/               # Auth, Product, Farmer, Order, Payment, Bulk, Notification, Admin
│   ├── middleware/                # JWT auth, role guards, validator, global error handler
│   ├── models/                    # User, FarmerProfile, Product, Order, BulkRequest, Review, Notification
│   ├── routes/                    # Express route definitions under /api/*
│   ├── seed/seedData.js           # Reusable sample dataset builder
│   ├── seed.js                    # CLI seed runner
│   ├── services/                  # Payment (Razorpay) & WhatsApp (Twilio) service modules
│   ├── tests/                     # Node test runner integration suites (Phases 1–8)
│   ├── .env.example
│   └── server.js
└── client/
    ├── src/
    │   ├── components/            # Layout, Navbar, ProductCard, Modals, ProtectedRoute
    │   ├── context/               # AuthContext, CartContext, ToastContext
    │   ├── pages/                 # Landing, Auth, Marketplace, Cart, Checkout, Orders, Bulk, Dashboards, Admin
    │   └── utils/                 # API client, accessible form validation, formatters
    └── package.json
```

---

## Setup & Installation

### 1. Prerequisites
- Node.js `v20+` and `npm`
- MongoDB (local `mongod` or MongoDB Atlas URI). *Note: If local MongoDB is not running and `USE_IN_MEMORY_DB_FALLBACK=true` is set in `server/.env`, the server starts an in-memory MongoDB and auto-seeds demo data automatically in development.*

### 2. Backend Setup
```bash
cd server
npm install
cp .env.example .env
```

Edit `server/.env` with your credentials if connecting to Atlas, Razorpay Test Keys, or Twilio WhatsApp Sandbox:

| Variable | Description | Default / Example |
| :--- | :--- | :--- |
| `PORT` | Backend API port | `5001` |
| `NODE_ENV` | Runtime mode | `development` |
| `CLIENT_URL` | Frontend origin for CORS | `http://localhost:5173` |
| `MONGO_URI` | MongoDB connection string (`memory` forces in-memory DB) | `mongodb://127.0.0.1:27017/farmdirect` |
| `USE_IN_MEMORY_DB_FALLBACK` | Falls back to in-memory MongoDB in dev if local DB unavailable | `true` |
| `AUTO_SEED_IN_MEMORY` | Auto-seeds sample data when starting an empty in-memory DB | `true` |
| `JWT_SECRET` | Secret key for signing JWTs | *(set a strong secret)* |
| `JWT_EXPIRES_IN` | Token lifetime | `7d` |
| `PLATFORM_COMMISSION_PERCENT` | Platform fee percentage deducted per order | `5` |
| `RAZORPAY_KEY_ID` | Razorpay **Test Mode** Key ID (`rzp_test_...` only) | `rzp_test_your_key_id` |
| `RAZORPAY_KEY_SECRET` | Razorpay **Test Mode** Key Secret | `your_test_secret` |
| `ENABLE_WHATSAPP_NOTIFICATIONS` | Set `true` to send real Twilio WhatsApp Sandbox alerts | `false` |
| `TWILIO_ACCOUNT_SID` | Twilio Account SID (`AC...`) | *(from Twilio Console)* |
| `TWILIO_AUTH_TOKEN` | Twilio Auth Token | *(from Twilio Console)* |
| `TWILIO_WHATSAPP_FROM` | Twilio Sandbox WhatsApp sender | `whatsapp:+14155238886` |
| `TWILIO_SANDBOX_JOINED_NUMBERS` | Optional comma-separated E.164 phones opted into Sandbox | `+919876543210` |

### Example `server/.env` (Without Real Credentials)
```env
PORT=5001
NODE_ENV=development
CLIENT_URL=http://localhost:5173
MONGO_URI=mongodb://127.0.0.1:27017/farmdirect
USE_IN_MEMORY_DB_FALLBACK=true
PERSIST_LOCAL_DB=true
AUTO_SEED_IN_MEMORY=true
JWT_SECRET=replace_with_a_strong_random_secret_32_plus_chars
JWT_EXPIRES_IN=7d
PLATFORM_COMMISSION_PERCENT=5

# Razorpay Test Mode ONLY (rzp_live_* keys are blocked)
RAZORPAY_KEY_ID=rzp_test_your_key_id
RAZORPAY_KEY_SECRET=your_test_secret

# Twilio WhatsApp Sandbox
ENABLE_WHATSAPP_NOTIFICATIONS=false
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_WHATSAPP_FROM=whatsapp:+14155238886
TWILIO_SANDBOX_JOINED_NUMBERS=
```

### 3. Frontend Setup
```bash
cd client
npm install
```

---

## Running the App

### One-Click Local Launch (macOS)
Double-click **`Start-FarmDirect.command`** in the project folder (`/Users/omvaghasiya/FARM`).
It will automatically:
1. Build the frontend if needed (`client/dist`)
2. Start FarmDirect at **http://localhost:5001/** with persistent local database storage saved in `.farmdirect-db/` (auto-seeded on first launch)
3. Open Google Chrome directly to **http://localhost:5001/**

You can drag `Start-FarmDirect.command` to your macOS Dock or bookmark `http://localhost:5001/` in Chrome for anytime access.

### Manual Development Mode (Two Terminals)

```bash
# Terminal 1 — Backend API (http://localhost:5001)
cd server
npm run dev

# Terminal 2 — React + Vite Frontend (http://localhost:5173)
cd client
npm run dev
```

### Seeding Sample Data (Real MongoDB)
If you are using a persistent local MongoDB or MongoDB Atlas URI in `server/.env`, populate sample farmers, products, orders, bulk quotes, and reviews:
```bash
cd server
npm run seed
```

### Seeded Demo Accounts
| Role | Email | Password | Notes |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin@farmdirect.in` | `Admin@123` | Approves farmers & monitors platform |
| **Farmer (Verified)** | `ramesh@farmdirect.in` | `Farmer@123` | Green Valley Organic Farm (Nashik) |
| **Farmer (Verified)** | `lakshmi@farmdirect.in` | `Farmer@123` | Sahyadri Orchard & Grains (Pune) |
| **Farmer (Pending)** | `sukhbir@farmdirect.in` | `Farmer@123` | Golden Harvest Fields (awaiting Admin approval) |
| **Customer** | `asha@farmdirect.in` | `Customer@123` | Regular household buyer |
| **Restaurant** | `chef@farmdirect.in` | `Restaurant@123` | Harvest Bistro Kitchen (bulk orders) |

---

## Testing & Production Build

```bash
# Run full backend integration test suite (Phases 1–8)
cd server
npm test

# Build optimized frontend bundle
cd client
npm run build
```

---

## Hosting & Deployment (Render + MongoDB Atlas)

FarmDirect is configured as a unified single-service deployment (`server/app.js` serves both `/api/*` and the compiled React SPA in `client/dist/`), avoiding cross-origin CORS/SSE issues on free-tier hosting.

### 1. Create a Free MongoDB Atlas Database
1. Sign up at [MongoDB Atlas](https://www.mongodb.com/atlas) and create a free **M0** cluster (pick AWS Mumbai / Asia Pacific region).
2. Under **Database Access**, create a database user and password.
3. Under **Network Access**, allow access from anywhere (`0.0.0.0/0`) so Render's dynamic outbound IPs can connect.
4. Click **Connect → Drivers** and copy the SRV connection string, adding `/farmdirect` before `?`:
   `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/farmdirect?retryWrites=true&w=majority`
5. *(Optional)* Seed sample farmers, products, and admin accounts into Atlas once from your machine:
   ```bash
   MONGO_URI="mongodb+srv://<user>:<password>@<cluster>.mongodb.net/farmdirect?retryWrites=true&w=majority" npm --prefix server run seed
   ```

### 2. Deploy to Render (via Blueprint `render.yaml` or Web Service)
1. Push your repository to GitHub (excluding `server/.env` and `.farmdirect-db/`).
2. In [Render Dashboard](https://dashboard.render.com/), click **New + → Blueprint**, connect your GitHub repository (`render.yaml` is auto-detected), or create a **Web Service** manually with:
   - **Build Command:** `npm run render-build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
3. Fill in `MONGO_URI` (and optional Razorpay Test Mode `rzp_test_*` + Twilio Sandbox variables). `JWT_SECRET` is auto-generated by Render when using `render.yaml`.
4. After deployment completes, open `https://<your-service>.onrender.com/api/health` to confirm `status: "ok"` and `database: "connected"`.
   > **Note:** Render's free tier spins down after 15 minutes of inactivity, so the first request after sleep may take ~30–50 seconds to wake up.

---

## Razorpay Test Mode & Twilio WhatsApp Sandbox Guide

### 1. Create a Razorpay Account & Generate Test API Keys
1. Visit [Razorpay Dashboard](https://dashboard.razorpay.com/) and create or sign in to a Razorpay account.
2. In the top bar, verify the mode toggle is switched to **Test Mode** (never Live Mode).
3. Go to **Account & Settings → API Keys → Generate Test Key**.
4. Copy the **Key ID** (starts with `rzp_test_`) and **Key Secret**.
5. Paste them into `server/.env` under `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`.
   > **Security Note:** FarmDirect strictly blocks `rzp_live_*` keys at runtime so real money can never be charged in this demonstration environment.

### 2. Configure Twilio Account & Join WhatsApp Sandbox
1. Sign up or log in at [Twilio Console](https://console.twilio.com/) and copy your **Account SID** (`AC...`) and **Auth Token** into `server/.env`.
2. Navigate to **Messaging → Try it out → Send a WhatsApp message**.
3. Note the sandbox WhatsApp number (typically `+1 415 523 8886`, so `TWILIO_WHATSAPP_FROM=whatsapp:+14155238886`) and your unique join code (e.g., `join green-harvest`).
4. **Join the WhatsApp Sandbox on your test phone:** Open WhatsApp on the customer's/farmer's phone and send the exact `join ...` message to **`+1 415 523 8886`**. Twilio confirms sandbox enrollment automatically.
5. Set `ENABLE_WHATSAPP_NOTIFICATIONS=true` in `server/.env` and restart the backend. (Optionally list joined numbers in `TWILIO_SANDBOX_JOINED_NUMBERS=+919876543210` or mark the sandbox opt-in checkbox in your FarmDirect **Profile** page.)

### 3. Testing Simulated Payments & Commission Flow
1. Log in as a Customer (`asha@farmdirect.in` / `Customer@123`), add produce worth e.g. `₹1,000` to Cart, and go to **Checkout**.
2. Choose **Razorpay Online Payment (Test Mode)** and click **Place Order**.
3. Complete the test checkout (with `rzp_test_*` keys configured, use official Razorpay test UPI `success@razorpay` or test Visa card `4111 1111 1111 1111`; without keys, use the built-in local Razorpay Test Simulator modal).
4. Verify the backend response & UI:
   - Order payment status updates to **PAID** with Razorpay Order ID & Payment ID stored in MongoDB.
   - Commission breakdown records `5%` platform fee (`₹50` on `₹1,000`) and `₹950` **Recorded Farmer Payable (Pending — Not Transferred)** on both Farmer Dashboard/Orders and Admin Panel.
   - Test **Failed** (`Simulate Failed Payment` or Razorpay test failure) and **Cancelled** (closing the Razorpay dialog) scenarios — click **Pay Now (Test Mode)** on Order Tracking / My Orders to retry.

### 4. Testing Real WhatsApp Sandbox Notifications
1. Ensure the buyer/farmer user profile uses an international E.164 phone number (`+91XXXXXXXXXX`) that has joined the Twilio Sandbox.
2. Place a Razorpay Test order and complete verification — real WhatsApp alerts fire for:
   - **Order Placed**
   - **Payment Verified** (triggered only after backend HMAC signature check)
3. Log in as the Farmer (`ramesh@farmdirect.in` / `Farmer@123`) and transition the order through **Confirmed → Packed → Out for Delivery (Dispatched) → Delivered** to trigger status WhatsApp alerts.
4. Inspect message SIDs, delivery statuses, and any errors under `/notifications` or Admin Panel → **WhatsApp Logs**.

### 5. Troubleshooting Common Errors
- **Twilio Error `63015` / "Recipient has not joined Twilio Sandbox":** The target `+91XXXXXXXXXX` phone has not sent the `join <code-words>` WhatsApp message to `+1 415 523 8886` (or the 72-hour Twilio sandbox session expired — resend the `join` message).
- **"Invalid recipient phone number":** Update the customer or delivery contact number to full international format `+91XXXXXXXXXX` (e.g. `+919876543210`).
- **"Payment signature verification failed (400)":** Confirm `RAZORPAY_KEY_SECRET` in `server/.env` matches the `RAZORPAY_KEY_ID` used by the server. Restart the backend after editing `.env`.
- **"Razorpay Live Mode is disabled (400)":** Replace any `rzp_live_...` key in `server/.env` with an `rzp_test_...` Test Mode key.
- **"WhatsApp notifications disabled":** Set `ENABLE_WHATSAPP_NOTIFICATIONS=true` in `server/.env` after filling `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN`. Orders and payments intentionally continue working even when WhatsApp is disabled or fails.

---

## Production-Style Enhancements (Phases 1–4)

### 1. Reliability & Payment Hardening
- **Idempotency Keys (`Idempotency-Key`):** Supported on `POST /api/orders`, `POST /api/bulk-requests/:id/convert`, and `POST /api/payments/create-order`. Keys are stored per user and scope in MongoDB (`IdempotencyKey` collection with TTL cleanup) so double-clicks or retries replay the original response without duplicating orders or double-decrementing stock. Mismatched payloads for the same key return `409 Conflict`.
- **Razorpay Test Mode Webhooks (`POST /api/payments/webhook`):** Uses raw body HMAC-SHA256 verification against `RAZORPAY_WEBHOOK_SECRET` (header `X-Razorpay-Signature`) to asynchronously reconcile `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`, and `refund.created` events while keeping `rzp_live_*` strictly blocked.
- **Rate Limiting:** `express-rate-limit` guards `/api/auth/*` (`AUTH_RATE_LIMIT_MAX`, default `60` / 15 min) and `/api/payments/*` (`PAYMENT_RATE_LIMIT_MAX`, default `50` / 15 min; skips `/webhook`), bypassed in `NODE_ENV=test` unless `ENABLE_RATE_LIMIT_IN_TEST=true`.

### 2. Buyer, Restaurant & Farmer Workflows
- **Saved Delivery Addresses:** `customer` and `restaurant` accounts can save, edit, set default, and remove delivery addresses via `GET/POST/PUT/DELETE /api/auth/addresses`, managed in **Profile** and selectable in **Checkout**.
- **One-Click Reorder:** `POST /api/orders/:id/reorder` re-validates live product availability, approval status, stock quantities, and current unit prices, merging valid items into the cart with clear warnings if anything was adjusted or skipped.
- **Itemized Receipt & CSV Export:** **Order Tracking** offers **Print / Save PDF** and **Receipt** (`.html` itemized invoice showing bulk discounts, 5% platform fee note, harvest date, batch codes, and payment details). **Farmer Dashboard** offers CSV export for both Orders and Recorded Payable History.
- **Harvest Traceability Batch Codes & QR Modal:** Deterministic batch codes (`FD-YYYYMMDD-XXXXXX-PPPP`) and scannable QR modals are available on both **Product Detail** and **Order Tracking** pages.

### 3. Live Order Tracking & Notification Controls
- **Server-Sent Events (`GET /api/orders/:id/stream`):** **Order Tracking** subscribes to real-time status and payment reconciliation updates via `EventSource` (`?token=<jwt>` redacted from HTTP request logs).
- **Admin WhatsApp Resend:** **Admin Panel → WhatsApp Logs** includes a **Resend** button (`POST /api/notifications/:id/retry`) for failed alerts.

### 4. Performance Indexes, Docker Compose & CI
- **Compound Indexes:** Defined on `Product` (`category`, `isOrganic`, `pricePerUnit`) and `Order` (`farmerId`, `status`, `createdAt`; `customerId`, `createdAt`).
- **Docker Compose:**
  ```bash
  docker compose up --build
  ```
  Starts `mongo:7`, `api` on port `5001`, and `web` (Nginx serving `client/dist` and reverse-proxying `/api/` with SSE buffering disabled) on port `8080`.
- **CI Workflow:** `.github/workflows/ci.yml` runs `npm --prefix server test` and `npm run build`.

---

## Agritech Feature Additions

### 1. Voice-Assisted & Multilingual Farmer Listing (`en`, `gu`, `hi`)
- Configured `i18next` and `react-i18next` in [client/src/i18n/](file:///Users/omvaghasiya/FARM/client/src/i18n/index.js) with **English**, **Gujarati (`ગુજરાતી`)**, and **Hindi (`हिन्दी`)** translations persisted via `localStorage` (`farmdirect_lang`) and optional user `preferredLanguage`.
- Added browser Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) assistant in `ProductFormModal.jsx` backed by the deterministic parser [voiceListingParser.js](file:///Users/omvaghasiya/FARM/client/src/utils/voiceListingParser.js) (normalizes Gujarati & Devanagari numerals/scripts, units, prices, organic flags, and common crops, with a graceful unsupported-browser fallback message).

### 2. Pre-Harvest "Crop Reservation" (Micro-CSA)
- Extended [Product.js](file:///Users/omvaghasiya/FARM/server/models/Product.js) (`listingType: 'ready' | 'pre_harvest' | 'flash_rescue'`, `expectedHarvestDate`, `reservationDepositPercent`, `reservedStock`, `harvestStatus`) and [Order.js](file:///Users/omvaghasiya/FARM/server/models/Order.js) (`orderType`, `isPreHarvestReservation`, `paymentPlan`).
- Supports deposit (`25%` configurable) or 100% upfront payments through existing Razorpay Test Mode / COD & 5% commission accounting, atomic `reservedStock` updates, rollback on cancellation, and `PATCH /api/products/:id/harvest-status` buyer WhatsApp notifications.
- Includes countdown badges (`Ready in X days`), Checkout deposit vs. full-pay radio options, and **Crop Reservations** tabs in Farmer Products and Buyer Orders.

### 3. "Imperfect Produce" & Flash Rescue Deals (Food Waste Fighter)
- Added flash rescue pricing/expiry fields (`originalPrice`, `rescueDiscountPercent`, `rescueExpiresAt`, `rescueReason`, `isRescueExpired`) on `Product` and `rescuedKg` tracking on `Order`.
- Public catalog (`GET /api/products`) auto-hides expired flash rescue deals, `POST /api/orders` blocks expired deals, `GET /api/products/impact/rescue-stats` + `GET /api/admin/overview` aggregate **Kg of Food Rescued** from delivered rescue orders, and Marketplace/Landing/Admin display live countdowns and impact counters.

