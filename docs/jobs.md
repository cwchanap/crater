# Part-time jobs

The player earns money by working a shift in any convenience store. E at the staff door, in the back corner beside the
counter, opens the offer: by day, 9:00 to 17:00 at ¥1,300 an hour, or by night, 22:00 to 6:00 at a quarter more. Eight hours
there are three minutes of play, on a clock of the shift's own; the choice also sets the city's time of day.

During a shift the player wears the uniform and has the clerk's place. There are two things to do, and both get a mark:

- **The till.** Customers walk in, pick things off the shelves and queue. Behind the counter the player scans what they
  bring, adds the hot food they ask for, and gives exact change, unless they pay by card.
- **The shelves.** Now and then one runs out. The player carries a crate to it from the staff door. If it stays empty for
  long, customers who wanted something from it leave.

Pay is the hours worked times the wage, and ¥150 for every customer who did not have to wait long. Walking out ends the
shift at once and pays for the hours so far. Wages go to a bank account, and the cash machines pay out only what is there,
so rent and shopping have to be earned.

## Approaches weighed

1. **The till and the shelves, in the shop itself (chosen).** Something to do at every moment, with one's hands on the
   goods, and all with the room and models there are: the world is not rebuilt.
2. The till only. Less to build, but the player stands still for the whole shift.
3. A fade and a pay slip. Cheapest, but it is a cash machine with a delay.

Simplifications: the shelves get a mark and do not look empty, customers do not mind the player or each other, nobody is
ever fired, and a player who does nothing is paid for the hours. Leaving the page ends the shift without pay.
The [shift sounds](sound.md) mark customer arrivals, payments, restocking and clocking out.

## How it is put together

| Module | What it is |
| --- | --- |
| `jobs.ts` | what a job pays and asks for (`Job`), the staff door's spot, and the record of what was worked |
| `shift.ts` | one shift anywhere: its clock, customers served, and pay |
| `storeDuty.ts` | what there is to do in a store: customers, queue and empty shelf, as plain data in the store's frame |
| `sale.ts` | one customer at the till: scanned goods, payment, change |
| `work.ts` | the player at work: joins the above with the store they are in |
| `jobPanel.ts`, `shiftHud.ts`, `jobsApp.ts` | the sheets, the bar and marks (put where the screen is free by `freeSpot.ts`), and the phone's app |
| `customers.ts`, `uniform.ts`, `crate.ts` | what is drawn |

The staff door is a spot like the shelves and the till (`docs/stores.md`), but not in `world.json`: `withStaffDoor` derives it
from the till and the depth of the room. Only convenience stores have it (`WORKPLACE`): Don Quijote and the 100-yen shops take
on nobody yet.

The balance is `bank` in `shop.ts`, beside the purse: `earn()` pays in and `withdraw()` moves money to the purse. Everything
in the city is still paid for from the purse with `spend()`.

## Adding a job elsewhere

`Shift`, `Job`, the bar, the marks, the offer and the pay slip know nothing of stores. A restaurant needs a `Job` with its
hours and wages, a spot of kind `staff` in its room (its `crew` spots are where the dishes and the staff come out), and a duty of its own beside `StoreDuty`: with the second one, `Work`
gets the duty to begin from the kind of place.
