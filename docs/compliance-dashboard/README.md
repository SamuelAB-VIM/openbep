# Compliance dashboard: a BIM plan and the building code, on one model

One screen that shows two checks of the same model:

- **BIM Execution Plan**: how many of the values the plan asks for are filled in, at each milestone. The plan is the requirement file saved by the [OpenBEP Builder](https://openbep.com).
- **Building code**: which rules of the National Building Code of Canada 2020, Part 9, pass, fail or need information. The rules and the engine come from [openbuildingcode.ca](https://openbuildingcode.ca).

It exists twice, with the same screen and the same counting:

| | Where | What it needs |
|---|---|---|
| VIM Flex workflow | [vim-flex/ComplianceDashboard](../../vim-flex/ComplianceDashboard) | VIM Flex, a `.vim` file, a requirement file |
| Web page | [web](web) | A browser. The results are worked out beforehand by `web/build.cjs` |

The same folders are in the [openbuildingcode](https://github.com/SamuelAB/openbuildingcode) repository. Take the code and the ideas, and improve on them. The full description of the screen is in [DESIGN.md](DESIGN.md).

## Floor plans are not in yet

The middle of the screen is a placeholder: "Floor plan: coming later". Please keep the space for it. DESIGN.md says what it will have to do.

## Pictures

The building is the made-up sample house of openbuildingcode.ca. The plan is made up too. The sample house was written from an IFC file, not from Revit, so its types read "IfcWall" and "IfcWindow".

| Picture | Shows |
|---|---|
| [1-plan.png](pictures/1-plan.png) | The start: elements coloured by how much is filled, LOD and share filled at each milestone |
| [2-category.png](pictures/2-category.png) | One category: the parameters to fill, then the elements, worst first |
| [3-element.png](pictures/3-element.png) | One element: over time, value by value, and its building code checks |
| [4-code-needs-information.png](pictures/4-code-needs-information.png) | Building code: the facts to fill in, the most useful first |
| [5-code-one-fact.png](pictures/5-code-one-fact.png) | One missing fact and the elements it concerns |
| [6-light.png](pictures/6-light.png) | Light theme |
| [7-light-parameter.png](pictures/7-light-parameter.png) | One parameter: filled or missing on each element |
| [8-light-rules.png](pictures/8-light-rules.png) | The model rules of the plan |

## Run the web page

Serve `web/site` with any static server (`python3 -m http.server` in that folder) and open it. The 3D viewer loads from public CDNs.

To check another model, from the `web` folder, with `npm install vim-format` done and both repositories cloned:

```
node build.cjs site/model.vim <requirement file.json> <openbep folder> <openbuildingcode folder> "Building name" "plan name" [organized levels.json]
```

`example-plan.openbep.json` is the plan in the pictures. Open it in the Builder and save its requirement file on the last step.

## Run it in VIM Flex

Copy the folder [vim-flex/ComplianceDashboard](../../vim-flex/ComplianceDashboard) into the user workflows folder that **Workflows > Manage Workflows** shows, then restart VIM Flex. User workflows need a valid licence. Open a model, then **Compliance**, then **Open the plan**.

## Organized levels

A model often has levels that are not floors: landings, tops of walls. The dashboard uses the model's own levels, unless you give it an organized levels file. In VIM Flex, open that file with the same button as the plan. On the web page, it is the last argument of `build.cjs`.

```
{
  "format": "openbep-organized-levels", "formatVersion": "1.1",
  "levels": ["Ground floor", "Second floor"],
  "elements": [{ "document": "House.rvt", "id": 1234, "level": "Second floor" }]
}
```

- `levels`: every level kept, lowest first.
- `elements`: the Revit element ID, the Revit document it is in, and its level. An element that is not listed keeps the model's own level. `"level": null` says the element is on no level. That is new in 1.1; files saved as 1.0 still open.
- A level can have another name than in the model. The dashboard then renames the level of the model that holds most of its elements.

The dashboard only reads the result. It does not work out which level an element should be on.

## Known limits

- One model at a time.
- The building code check runs on models of up to 20,000 elements. Part 9 is for houses and small buildings.
- Rules that no single Revit parameter can answer are listed as "Asked for, not counted". They do not lower the score.
- The building code reader knows Revit's English parameter names only.
- This version without floor plans was tested against a stand-in for VIM Flex. The version it comes from ran in VIM Flex 1.5.9.1.

## Where the code comes from

- `engine/reqeval.js`, `snapshots_to_series.js`, `read_plan.js`, `auto_header.js`, `vim_snapshot.js`: copies of OpenBEP's `compliance/tools/`.
- `engine/code-*.js`: copies of Open Building Code's `tools/vimflex/BuildingCodeCheck/`. Code MIT, rules and data CC BY 4.0.

Change those at the source, then copy them again.
