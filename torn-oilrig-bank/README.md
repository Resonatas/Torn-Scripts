# Torn Oil Rig Bank Points

Floating, hideable box on your job page (`companies.php?step=your`) for the Oil Rig job.

- **Job points**: your Oil Rig job points
- **Purchases**: `floor(points / 3)` (1 purchase = 3 points = 1 hour off your bank deposit)
- **Time**: total hours, shown as `X days Y hours` once it reaches 24 hours or more
- With an API key it also shows your bank time left, what's left after spending, and how many purchases you actually need to finish

It never buys anything; it only does the maths.

## Install
Tampermonkey/Violentmonkey: new script, paste `torn-oilrig-bank-points.user.js`, save. TornPDA: Settings > Advanced > User scripts.

## Data
Click the gear button. Either:
- paste a Torn API key (**Limited** access). It calls `user?selections=jobpoints,money` (tagged `comment=OilRigBank` in your key log). The key is stored only in your browser.
- or type your job points yourself (used when no key is set).

## API usage
At most **one call per 60 seconds**, whatever you do. Page loads, Refresh and Save all share the same stored timer, across tabs too. While it runs, Refresh is greyed out with a countdown and the last result stays on screen. Failed calls count as well, so errors can't cause retry spam. Nothing polls in the background.

## Box
Use the dash button to hide the box. The fuel-pump tab on the right edge brings it back. Drag the header to move it; the position is remembered.

Note: the API field names (`jobpoints.companies[*].name/jobpoints`, `city_bank.time_left`) were written from memory and have not been checked against a real call.
