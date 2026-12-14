## Summary
- Cause of the flake: a roll lasts 15 s of game time, about 0.4 s of real time at ×40, and the test polled every 200 ms, so a roll could come and go between two polls and `rolled` stayed 0.
- Fix: the roll clock (×8 while a roll is open, ×40 otherwise) now runs inside the page on a 20 ms interval, so the test's click lands on a roll that is open.
