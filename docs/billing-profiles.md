# Restaurant billing profiles

An Admin or Owner with settings access can open **Admin → Restaurant Settings → GST and billing**. The existing bill header form saves business details and GSTIN separately. Changing GSTIN alone does not change prices.

The billing settings form controls the restaurant's food tax rate, how menu prices include tax, the bill prefix and the receipt footer. The sample uses a ₹250 dine-in purchase. Changing a prefix continues the existing sequence. Payment receipt numbers keep their own sequence.

| Mode | Calculation |
| --- | --- |
| Original | 5% added to food. Dine-in rounds to rupees, parcels to paise and storefront to paise with ties to even. |
| Exclusive | Add the configured percentage to menu prices. Round tax to paise. |
| Inclusive | Extract tax from the menu amount. A ₹105 item at 5% stores ₹100 net and ₹5 tax. |
| No GST | No food or packaging tax. |

Configured rates apply at order level. Parcel packaging retains its separate tax setting except in No GST mode. Inclusive rates apply to food only. For inclusive and exclusive pricing, assign optional rates per menu item. Zero is allowed for an override. The calculation groups active quantities by rate before rounding. Choose combined tax, CGST and SGST, or IGST manually. Tablo does not infer tax eligibility or place of supply. Split bills carry rounding across shares to preserve the original components.

Optional invoice fields include the registered name, address, state, business registration and FSSAI number. Phone and email printing can be hidden. Select at least one counter payment method from Cash, UPI and Card. These choices apply to new bill snapshots, including mixed counter payments. Storefront online payment configuration remains separate.

## Compatibility

Migration `20261214020000_AddBillingProfiles` adds nullable text columns to RestaurantSettings and TableBills. It does not update rows. A null bill snapshot always uses the original rules, including when a restaurant later changes its configuration. New bills capture the active profile. Additional orders and split children use that snapshot. Settled receipts read stored amounts. Existing restaurant profile fields retain their separate behaviour.

Apply the migration before running the updated API. Update the API before the frontend so QR visit reviews and the public pricing endpoint are available. Avoid running mixed API versions after a restaurant starts using custom pricing. Removing the snapshot columns would lose the pricing rules for open bills.

## Isolated migration regression

From the repository root in PowerShell, run the following commands.

```powershell
$prefix = Join-Path $env:TEMP ([guid]::NewGuid().ToString())
npm install --prefix $prefix --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.6.3
node scripts/verify-billing-migration.mjs $prefix
```

This runs the migration SQL in an in-memory PostgreSQL instance with synthetic records in a reduced schema. It compares legacy fields, simulates an isolated settings change and checks a saved bill snapshot. It does not connect to the application database or exercise EF Core or HTTP requests.

## Verification before rollout

On an isolated PostgreSQL database, compare open and settled bills before and after migration. Save a custom profile, append an item to a pre-existing bill, reprint a settled receipt and check a new bill at another table. Compare subtotal, tax, bill number, payment balance and total. Check no other restaurant changed. Exercise cancellation, inclusive split shares and parcel packaging with and without tax. A split that cannot conserve the recorded charges is refused.

The automated coverage includes BillingProfileTests, OrderWorkflowTests.SettingsChangesOnlyAffectNewBills, billing-profile.test.mjs and payment-receipt.test.mjs. PostgreSQL tests use the existing isolated billing fixture.
