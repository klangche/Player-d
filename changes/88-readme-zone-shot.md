Type: bug

Summary: The README workflow failed in "Take the screenshots". The
screenshot script waited for `.zone-card` on every page, but the zone
page shows `.zone-view`, so the run timed out on `/z/showroom`. Each
screenshot now names the element it waits for. The README workflow
writes the screenshots, the version and the feature flags again.

Breaking: no.
