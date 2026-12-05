# Dashboard wording

Use “ranger response” or “ranger responses” in visitor-facing copy for source records. Use “animals” for animal counts. Keep these units distinct.

## Monthly data update

1. Refresh from NYC Open Data on the first of each month once hosting is active. Keep the newest 1,000 records by initial call time. Check that the source update timestamp stays stable during retrieval and that the snapshot is complete and sorted before replacing it. Keep the previous snapshot if validation fails.
2. Display NYC's source update date. Derive the Time period default start and its month options from the ranger response dates in the refreshed snapshot. Last 7 days uses New York calendar dates, including today. Use the ranger response timestamp for the six-hour time-of-day filters.
3. Keep the original source fields. Treat Domestic as tooltip detail. For a Domestic-only class, use the recorded species to assign an animal class. Review new or ambiguous species names and use Class unconfirmed until the class can be assigned. Keep species names in tooltips.
4. Normalize Coyotes and Deer to Mammals, the two marine mammal categories to Marine Mammals, fish variants to Fish, Raptors to Birds, and all small-mammal categories to Small Mammals. Show the original RVS or Non-RVS designation in Additional data with its expandable definition when supplied.
5. For a record with multiple animal classes after normalization, assign at least one animal to each class when the recorded total permits. Use the species description to allocate the remainder where it gives a clear clue. Distribute the remainder evenly when it does not. Flag inferred allocations with an asterisk and explain the incomplete source information. Keep a single mixed entry when the total cannot cover each class.
6. Reconcile the animal totals to the source, count each ranger response once in response metrics, and verify the class filter and map counts. Keep recorded zeros. Preserve unmatched locations in the response statistics and map only records that can be placed confidently. Keep source locations approximate where appropriate.
7. Spot-check legend colors, class-colored dots and cluster counts, health and date filters, abbreviation help, and the tooltip's response counter, title, location, and selected state. Hide blank or negative-answer detail rows, duplicate location fields, and cluster summaries in the tooltip.

## GitHub Pages deployment

Use GitHub Actions as the Pages publishing source. The workflow refreshes the snapshot in the runner, packages the static site, then deploys it directly. It does not commit refreshed data back to the repository. A failed fetch or validation stops publication and leaves the existing production deployment in place. Use the monthly workflow run logs to review new Domestic-only species.

Run `python3 build_pages.py _site` with a new output directory to preview the publication files using the checked-in snapshot. The publication uses relative URLs for project sites and custom domains. Versioned asset names change only when their contents change.
