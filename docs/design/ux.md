# ExpenseIQ: how it looks and works

## Pages

| Page | Address | Who uses it | What they do here | Requirements |
|---|---|---|---|---|
| Login | `/login` | Anyone signed out | Reads the demo sign-in (`admin` / `admin`, for demo use only), signs in, sees a clear error on wrong details | R1–R3, R5 |
| Home | `/` | Signed-in user | Sees this month's income, expenses, balance, spending by category and the five latest transactions; taps Add transaction | R6–R10 |
| Transactions | `/transactions` | Signed-in user | Searches, filters All/Expenses/Income, reads the list grouped by day, edits or deletes (with confirmation) | R15–R20 |
| Add transaction | `/transactions/new` (edit: `/transactions/:id/edit`) | Signed-in user | Enters type, amount, category, date and note; sees errors beside the field | R11–R14, R21 |
| Insights | `/insights` | Signed-in user | Picks a date range, reads spending by category, taps a category to see its transactions, reads monthly and daily spending | R22–R28 |
| Chat | `/chat` | Signed-in user | Types an entry or a question, saves, edits or cancels a proposed entry, uses suggested questions, reopens or deletes past chats | R29–R42 |
| Categories | `/categories` | Signed-in user | Adds, edits and deletes own categories (after a confirmation showing how many transactions move to Others) | R43–R50 |
| Settings | `/settings` | Signed-in user | Loads sample data, clears all data after confirmation, logs out | R4, R51, R52 |

## Navigation

- Every signed-in page has a header with the ExpenseIQ name and a Log out button (R4), and a menu row with Home, Transactions, Insights, Chat, Categories and Settings. The page you are on is underlined and marked "current" for screen readers, so colour is not the only signal.
- A signed-out person who opens any address is sent to Login (R5). After signing in, the person lands on Home.
- Home has a large Add transaction button. Saving a transaction returns to Transactions, with the new entry shown in its day group and a "Transaction saved." message. Cancel returns to where the person came from.
- Insights category rows open the transactions behind them in the same page, below the table.
- Delete actions open a small confirmation box with a clear action name (for example "Delete transaction") and Cancel. Escape closes it.
- Chat saves stay in chat; a "Saved" line with the amount replaces the Save button.

## Main flows

### First expense in 30 seconds
1. Sign in with the details shown on the login page. Home opens.
2. Tap Add transaction. The form opens with Expense chosen, today's date and the cursor in Amount.
3. Type 500, pick Food & Dining, tap Save transaction.
4. Transactions opens with "Transaction saved." and the new entry under Today.

### Add by chat
1. Open Chat, type "I spent 500 on lunch", press Send.
2. Chat shows a card: ₹500.00, Food & Dining, today's date, note "lunch", with Save, Edit and Cancel. Nothing is stored yet.
3. Tap Save. The card becomes "Saved: ₹500.00 in Food & Dining." Cancel discards it. Edit turns the card into fields to change before saving.
4. If the amount is missing, chat asks "How much was it?" and shows no card.

### Check a figure
1. Ask "How much did I spend on food this month?" Chat answers with the total.
2. Open Insights (range defaults to this month). The Food & Dining row shows the same total.
3. Tap the row to list the transactions behind it.

### Delete a category
1. On Categories, tap Delete beside a custom category. Ready-made ones show no Delete.
2. The box says "12 transactions will move to Others." Tap Delete category to confirm.
3. The list updates, with "Category deleted. 12 transactions moved to Others."

### Demo data
1. Open Settings, tap Load sample data, see "Sample data added."
2. When finished, tap Clear all data, confirm in the box, see "All data cleared."

## States

| Page | While loading | When empty | When something goes wrong | After success |
|---|---|---|---|---|
| Login | Button reads "Signing in…" | n/a | "Wrong username or password." (and "Sign-in needs Redis, which isn't running." if the service is down) | Opens Home |
| Home | "Loading this month…" | "No transactions this month yet. Add your first one." | "Couldn't load Home. Try again." with a Try again button | Totals and list refresh at once |
| Transactions | "Loading transactions…" | "No transactions yet. Add one or load sample data in Settings." / with filters: "Nothing matches your search." | "Couldn't load transactions. Try again." | "Transaction saved." / "Transaction deleted." |
| Add transaction | Button reads "Saving…" | n/a | Messages beside fields: "Amount must be more than zero.", "Amount can have at most two decimal places.", "Date can't be in the future.", "Pick a category that fits this type." | "Transaction saved." |
| Insights | "Loading insights…" | "No spending in this date range." | "Couldn't load insights. Try again." / "Pick a start date that is before the end date." | Figures refresh at once |
| Chat | "Thinking…" | "No past chats yet. Try a suggested question." | "The AI is unavailable right now. You can still add transactions by hand." / "You're sending messages too fast. Wait a minute and try again." / "I can only help with your own income and spending." / "I don't give investment or tax advice." | "Saved: ₹500.00 in Food & Dining." |
| Categories | "Loading categories…" | "You haven't added any categories yet." | "A category with this name already exists." / "Enter a name." | "Category saved." |
| Settings | Buttons read "Working…" | n/a | "Couldn't do that. Try again." | "Sample data added." / "All data cleared." |

## Look and feel

Mobile-first, one column on a phone and a centred column up to 960 px wide on desktop, left-aligned text and a light grey page behind white panels. Headings use Space Grotesk, body text DM Sans, at 1rem. Spacing moves in steps of 0.25rem. The important number on each page is the largest thing on it. Teal is for the main button, links and focus of attention only; amber is a highlight behind dark text (current filter, the chat proposal card).

Building blocks:
- **Primary button:** solid teal, white text; one per page for the main action. **Secondary button:** white with a border, for Edit, Cancel and most actions. **Danger button:** white with a red border and red text, used only in delete confirmations.
- **Form fields:** label always above the field, 2.75 rem tall, visible border. Errors appear under the field in red with the word "Error:" and are linked to the field.
- **Tables and lists:** plain rows with thin dividers. Amounts are right-aligned with Indian grouping (₹1,25,000). Income carries a "+" and expenses a "−", never colour alone.
- **Bars:** each bar sits next to its name, amount and share as text; a table gives the same figures (R7, R28).
- **Messages:** a bordered box with a bold word first ("Saved", "Error", "Note"), so meaning is not only colour.
- **Focus:** a 3 px dark outline on every link, button and field.
- **Phone:** the menu wraps into three columns, tables become stacked rows where needed, buttons fill the width, nothing scrolls sideways at 360 px.

Install Space Grotesk and DM Sans with the web app from its @fontsource package; never load it from another site.

## Choices made for you

| Choice | What I picked | Why |
|---|---|---|
| Main colour | Teal #1F7A6B instead of the requested #2C9684 | The requested teal reaches only 3.6:1 with white text. #1F7A6B reaches 5.2:1, the nearest shade that passes. |
| Accent | Amber #EEA62B as given, always behind dark text | Amber as text would fail contrast. |
| Background | #F6F7F9 as given | Named in the idea. |
| Typefaces | Space Grotesk for headings, DM Sans for text, with system fonts as backup | Named in the idea. |
| Navigation | Menu row at the top, same on phone and desktop | Six pages fit; no hidden menu to find. |
| Add form | Its own page, not a pop-up | Easier on a phone and keyboard; Home reaches it in one tap. |
| Add form defaults | Expense, today's date, cursor in Amount | The most common entry takes the fewest steps. |
| Category list in form | Changes with Expense/Income and resets the choice | Follows R14. |
| After saving | Go to Transactions with a confirmation | Shows the result straight away. |
| Density | Comfortable, large tap targets (2.75 rem) | Mostly phone users who are not technical. |
| Charts | Plain bars with text figures beside them | Meets R28 without colour reliance. |
| Income vs expense | "+" and "−" signs plus the word | Never colour alone. |
| Delete confirmations | Small box naming the action, Escape closes | Required by R16, R48, R52. |
| Chat proposal | Amber-backed card with Save, Edit, Cancel | Clearly different from normal messages; nothing saved yet. |
| Past chats | A list under the chat box, with Open and Delete | Reachable without another page. |
| Chat notice | One line: "Messages are sent to an AI service. Avoid personal details." | HLD decision D4. |
| Search | Search box applies as you type, with filter buttons beside it | Fewest steps. |
| Date range | Two date fields and an Apply button | Plain and keyboard friendly. |
| Login page | Demo details shown in a note box above the form | Required by R1. |
