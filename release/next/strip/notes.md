## Summary

- `#bgScore` was drawn only on the `bg` and `tracker` change flags, which a running match seldom raises: it stayed on the preparation's countdown and 0 resources (seen on the `bg-5-assault` screenshots). The frame loop's HUD pass now draws it beside the map window; `renderBgScore` writes the DOM only when its text changes.
- The battleground spec asserts the gates' line is gone once a base is assaulted.
