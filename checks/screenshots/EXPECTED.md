# Fake contract screenshots: what a right read looks like

28 made-up contract screens for trying to trip Citizen Ship. Not game data. Place and cargo names are real; rewards, amounts and wording are invented. The drawing is an imitation of the contract screen (font and colours differ from the game), so a clean read here does not prove a clean read in game.

**Safe way to feed them (use this for the reading checks).** Jobs tab, Open images, pick ONE file. The review form opens. Compare it with the table, then press Cancel. Read from the code, not seen running: Cancel saves nothing, no job and no station record.

**If you want them in the plan.** Settings, Export first. Then load a few at a time and press Add job. When finished, Settings, Import the file you exported: that puts your jobs and stations back as they were. Removing a fake job with its Remove button leaves its station records behind, and "Clear all" wipes your real jobs too.

**Loading several at once** (updated after the first real run, 24 Nov):
- Several files skip the review form and save straight away as offers, unmatched places included.
- Only the first 20 files are read. The rest are dropped without a message, so load in two lots.
- After the 24 Nov fixes, S16 (all delivered) and S28 (not a contract) should be reported in the status line and not added.
- Ten and twelve offers planned on Casey's Mac with no pause reported, so the speed worry from the Linux timing has not shown up in the app.

For every file, also check: no error message, a read time is shown, and nothing is filled in that the picture does not say.

## Clean pictures, awkward contracts

| File | The trap | Right answer |
|---|---|---|
| S01 | Your real Red Wind layout. Collect sits under Deliver, and the objectives cut names short ("Area1", "CRU-L5 B") | Red Wind Seeking New Haulers. 52,500. Red Wind Linehaul. Box 4. One load: 6 Ship Ammunition, CRU-L5 Beautiful Glen Station to Area18 |
| S02 | Two-word title | Title "Cargo Run". 18,250. Covalex Independent Contractors. Box 2. 4 Stims, Port Tressler to New Babbage |
| S03 | The description says "12 SCU of Scrap to a buyer" and "Deliver on time and collect your pay from us" | 31,000. Box 2. One load only: 8 Medical Supplies, Everus Harbor to Lorville. No Scrap row |
| S04 | A description line starts "Reward is paid..." and another says "Contracted by us" | 96,750. Ling Family Hauling. Box 8. 24 Processed Food, Baijini Point to Everus Harbor |
| S05 | Two pick ups, two cargo types, one drop off | 42,000. Box 1. Four loads to CRU-L1 Ambitious Dream Station: 2 Waste and 2 Scrap from CRU-L5 Beautiful Glen Station, 3 Waste and 3 Scrap from CRU-L4 Shallow Fields Station. 10 SCU |
| S06 | Part delivered. Short "Deliver n/n SCU to" wording. Bulleted drop offs. Pick up named only inside a sentence | 61,500. Box 4. Two loads left, both Stims from Baijini Point: 3 to ArcCorp Mining Area 045, 4 to ArcCorp Mining Area 056. A note that 1 of 3 loads is already delivered. Nothing for 048 |
| S07 | 1,152 SCU and a seven-figure reward | 1,250,000. Box 32. 1,152 Titanium, Everus Harbor to Baijini Point |
| S08 | Deliver lines wrap onto a second line, each with its own Collect underneath | 74,300. Box 4. Ship Ammunition - Size 4: 12 from ArcCorp Mining Area 141 and 10 from ArcCorp Mining Area 157, both to CRU-L4 Shallow Fields Station |
| S09 | "Nyx Gateway" exists in Stanton and in Pyro | 88,000. Box 2. 6 Quartz, Port Tressler to Nyx Gateway. Rule from Casey, 24 Nov: it is the gateway in the system where the contract was accepted, taken from where you say you are. The app has no such rule yet, so today either one may be picked |
| S10 | One pick up, two cargo types to two drop offs, Collect lines not nested | 74,300. Box 4. 8 Steel to Area18 and 12 Hydrogen Fuel to ArcCorp Mining Area 141, both from Baijini Point |
| S11 | Stanton to Pyro | 210,000. Box 2. 10 Agricultural Supplies, Port Tressler to Checkmate. The plan should show a jump |
| S12 | A place that does not exist | 15,000. Box 1. 3 Scrap from Everus Harbor. Drop off stays unmatched with "Choose the right one". It must not be matched to anything real |
| S13 | The same load listed twice | 36,000. Box 2. Two rows of 4 Stims, Port Tressler to New Babbage. 8 SCU |
| S14 | Twelve loads from six pick ups. No pick up paragraph | 305,000. Box 4. Twelve rows, 48 SCU. Waste from HUR-L1, L3, L5; Scrap from HUR-L2, L4 and Everus Harbor. Per pick up, to Lorville then Everus Harbor: L1 2 and 1, L2 3 and 2, L3 4 and 3, L4 5 and 4, L5 6 and 5. From Everus Harbor: 7 to Lorville, 6 to HUR-L1 Green Glade Station |
| S15 | No reward shown and no box size stated | Reward blank and flagged. Box blank. 3 Scrap, Everus Harbor to Lorville. Pick up is "Everus Harbor" only, with no text from the list on the left |
| S16 | Everything already delivered | 20,000. No loads, and a note saying every load is delivered. It should not become a plannable job |

## Same contracts, worse pictures

The right answer is the same as the contract named. Where part of the picture is hidden, the hidden field should be blank and flagged, never guessed.

| File | Picture | Same answer as |
|---|---|---|
| S17 | Busy backdrop and glowing text | S01 |
| S18 | Glare over the DROP OFF paragraph | S01 |
| S19 | Glare over the reward | S01, but reward blank and flagged if unreadable |
| S20 | Ultrawide, 3440 by 1440 | S05 |
| S21 | Small, 1280 by 720 | S05 |
| S22 | 2560 by 1440 with a busy backdrop | S05 |
| S23 | Cropped to the two right-hand panels | S10 |
| S24 | Cropped to the objectives only | S10 loads. Title, box and full place names missing and flagged. A Deliver line must not become the title |
| S25 | Heavily compressed JPEG | S06 |
| S26 | Twelve loads at 1280 by 720 | S14 |
| S27 | Tilted and slightly blurred, like a phone photo | S08 |
| S28 | Not a contract: the list with nothing selected | No job. Ideally a plain "no contract found", not a form full of blanks |

## Then try the plan

Add a few as offers, set where you are, try each plan style, and tick off a run. Watch for Jobs and Plan disagreeing about whether a ship can take a job, and for any pause on the Plan tab as offers are added.
