# Waiter service ratings

Apply `20261214050000_AddWaiterRatings` after [waiter assignment](waiter-orders.md). It adds a separate table with one primary key per order and an index for monthly reporting. It leaves restaurant, order, payment and bill rows unchanged. It does not backfill historical ratings.

## Customer flow

Enable waiter assignment for new dine-in orders. A member of the QR party can rate a served order on the confirmation, menu or bill screen for 24 hours after service. The assigned employee must have the Waiter role. If a manager accepts an order, hand it to the responsible waiter before marking it served.

Select one to five stars and optionally leave up to 500 characters. The first submission counts for the entire party for that order. Other party members see a confirmation without the stars or comment. The customer needs the original party session even after settlement. No separate rating link is issued.

The server checks the table, restaurant, dining group, original bill, current order status and assignment timestamp. The waiter ID and name come from the order. The rating records the assignment at submission time and stays with that person if the order is later reopened. It does not change the bill. Feedback is stored as entered apart from trimming surrounding whitespace.

## Manager flow

Open **Staff Management → Monthly waiter performance** with an Admin or Owner account that has staff management access. Choose a month or refresh. Months use the submission time in India, including the first instant of the month and excluding the first instant of the next month.

The report groups ratings by employee ID. It shows average stars, rating count, five-star count and the latest 20 comments for the restaurant that month. A waiter needs at least three ratings to qualify for the highest average. Exact ties share the award. A single five-star rating still appears in the list. Employees with zero ratings do not appear. Averages are displayed to two decimal places.

## Checks

Run the isolated PostgreSQL regression described in [billing profiles](billing-profiles.md). It tests the migration, constraints and representative monthly SQL against synthetic records. Run `node --test tests/waiter-ratings.test.mjs` from tablo for mocked component interactions. The controller and eligibility tests are in `Tablo.Api.Tests/WaiterRatingTests.cs`.

For an authenticated check on an isolated API, join the same QR party on two devices, serve a tracked order, submit feedback on one device and confirm the second cannot submit again. Check another restaurant cannot see the feedback and compare the bill before and after.
