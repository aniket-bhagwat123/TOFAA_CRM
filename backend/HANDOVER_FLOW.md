# OMS handover flow

The handover is what the CRM gives the order system (OMS) for a deal. This file is the flow from end to end.
Field-by-field API details are in [OMS_ORDER_API.md](OMS_ORDER_API.md).

## End to end

```
CRM                                              OMS
1. Agreement prepared
2. KAM starts the handover        (draft)
3. KAM sends it for approval      (pending_approval)
4. Sales Manager approves         (approved)  -->  5. Reads it: GET /api/v1/handovers
   Deal marked Won, order "ready"
                                              <--  6. Payment status: POST .../{HO}/payment
                                              <--  7. Order stage:    POST .../{HO}/status
                                                      accepted > design_and_procurement > warehouse_ready
                                                      > packing > dispatched > delivered
   CRM order status follows the OMS stage
```

- **The OMS pulls.** The CRM does not push; the OMS reads about every 5 minutes, using `updated_since`.
- **Payment status** (`pending` or `success`) is only shown in the CRM. It changes no payment record or order stage.
- **Side stages:** the OMS can also send `on_hold` or `cancelled`, each with a note.

## What the CRM shows for each OMS stage

| OMS stage | CRM order status |
|---|---|
| (handover approved) | `ready` |
| `accepted` | `accepted` |
| `design_and_procurement`, `warehouse_ready` | `production` |
| `packing` | `packed` |
| `dispatched` | `dispatched` once all kits have left, until then `packed` |
| `delivered` | `delivered` once all kits arrive, until then `dispatched` or `packed` |
| `on_hold` | `on_hold` |
| `cancelled` | `cancelled` |

`delivered` and `cancelled` are final. An older message is ignored, and the status never moves backwards.

## Not sent to the OMS

Selling price, margin, GST, transport charges, billing name, GSTIN and internal notes.

## To confirm with the OMS team

- The stage names, and `warehouse_ready` showing as `production`.
- Test and live base URLs.

## Steps inside the CRM

| Step | Who | Status after |
|---|---|---|
| Start the handover from a deal | CRM user with access to the deal | `draft` |
| Save the form (may be incomplete) | CRM user | `draft` |
| Send for approval (the form must be complete) | CRM user | `pending_approval` |
| Approve | Sales Manager or Admin | `approved`, version goes up |
| Reject, with a note | Sales Manager or Admin | `rejected` (correct it and send again) |
| Change an approved or waiting handover | CRM user | `draft` (needs approval again) |
| Cancel, with a note | CRM user | `cancelled` |

A handover can be started only when the deal is not lost, the agreement is prepared, and any custom contract terms
are approved. Deals made by hand never go to the OMS.

**What the OMS sees:** only the last approved version. Editing does not change it until it is approved again.
Approving marks the deal Won. Cancelling a handover the OMS has already read is sent to the OMS as `cancelled`;
one it never read cancels the order straight away.

## Needed before sending for approval

- Client company name, and a Sales Owner with name and email
- Kit Quantity and Requested Delivery Date
- At least one Element, each with a name and quantity per kit
- At least one Delivery Location, each with address, city, state, 6-digit pincode, contact name and contact phone
- Location quantities that agree with the number of kits
- A sample approval, if any part is filled, needs approver name, date and evidence file

A location that already has a shipment cannot be removed.

## Contact phone (delivery location)

Changed in the CRM screens (handover form and agreement delivery): the box now has a country code list with flags.
The server, the field name (`contact_phone`) and the OMS API are unchanged; it is still text, up to 25 characters.

| Country | Saved as | Example |
|---|---|---|
| India | 10 digits, no code | `9876543210` |
| United States / Canada, United Kingdom, United Arab Emirates, Singapore, Australia | code and number | `+447911123456` |

The box now accepts digits only and stops at the country's length, so extensions and a second number can no longer
be typed there. Numbers saved before the change are not altered until someone edits them.

## Code

| Part | File |
|---|---|
| Rules and status changes | `src/modules/orders/handover.py` |
| Completeness checks, what the OMS receives | `src/modules/orders/handover_rules.py` |
| Request shapes | `src/modules/orders/handover_schemas.py` |
| Screen endpoints (`/api/v1/orders/.../handover`) | `src/modules/orders/handover_router.py` |
| Form | `frontend/src/components/orders/handover-form.tsx` |
