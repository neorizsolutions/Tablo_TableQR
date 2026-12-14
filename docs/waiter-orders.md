# Waiter assignment and order alerts

Enable **Waiter assignment and alerts** in Admin → Restaurant Settings or during the final onboarding review. It starts off. Apply migration `20261214040000_AddWaiterAssignments` after the billing and onboarding migrations before running the updated API.

## Order ownership

- Only new dine-in table orders created while the preference is on participate. Changing the setting leaves open orders alone. No old order is assigned retroactively.
- A staff submission takes the employee ID from the authenticated session. A QR order starts unassigned. Accepting it on the floor records the person who accepted it, including an administrator or owner if they accept it.
- Adding items, kitchen work and moving a status backwards retain the assignment. The employee who marks an order served remains a separate record.
- Admins and owners with floor access can hand off an accepted, preparing or ready order to an active waiter in the same restaurant with floor access. The API compares the previous assignment ID and timestamp under the order lock. The current assignment stores the employee ID, name at assignment and UTC assignment time. There is no separate handoff history.
- **My orders** filters active assignments on the floor. Completed and cancelled orders leave the active feed. The staff-only feed keeps names off the customer order response.

## Delivery

The overview and operations dashboard show incoming QR orders for staff with floor access. Ready alerts go to the assigned person. An active handoff alerts the new waiter. On opening the dashboard the current new and ready orders appear without replaying old toasts. The UI uses SignalR to refresh after changes and rejoins the restaurant group on reconnect. While enabled or tracking active orders, it also checks every 15 seconds in the foreground.

These are in-app alerts. There is no push delivery when the site is closed, persistent read history, SMS or email.

## Verification

The [isolated PostgreSQL script](billing-profiles.md) applies the waiter migration to synthetic rows inside a transaction. It compares existing orders, exercises simulated conditional acceptance for two tenants and rolls the fixture back. Run `node --test tests/waiter-orders.test.mjs tests/restaurant-onboarding.test.mjs` from tablo for alert and setup checks.

The .NET tests include WaiterAssignmentTests and OrderWorkflowTests.WaiterOptInOnlyAppliesToNewOrders. For live verification use an isolated API database and separate waiter sessions. Check an order placed before opt-in, simultaneous QR acceptance, a staff order, a manager handoff, a kitchen ready event, reconnect and cancellation. Verify the old waiter stops receiving ready alerts and financial amounts remain unchanged.
