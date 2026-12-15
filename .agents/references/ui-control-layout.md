# Control layout review

Apply this check when changing or reviewing a rendered interface. Use the product's design system and supported viewports. Inspect the affected area at a narrow and a wider layout where both are supported. Include states that change the layout, such as long labels or values, wrapped rows, validation messages, expanded pickers, dialogs, and scrolled regions.

| Check | What to look for |
| --- | --- |
| Spacing and crowding | Separate independent controls with visible space. Check the gaps from label to field, field to field, and row or group to the next group. Give related controls room to read and tap, with more separation between groups. Look for borders or text touching unintentionally, tight panel edges, and focus rings clipped by a neighbour or container. |
| Overlap | Check for controls, text, validation messages, and icons covering one another. Scroll with sticky headers and footers in place and open menus, sheets, and dialogs. Check that independent targets stay distinguishable and operable. Joined controls, icons inside inputs, and intentional overlays can share space when their labels, focus indicators, and targets remain clear. |
| Placement and grouping | Put each label with its field and each action with the item or section it affects. Check reading order and where the primary action lands after wrapping. Flag actions that look stranded, appear to belong to the next field or row, or require the user to search away from the work they control. |
| Alignment | Compare repeated fields, option rows, and action groups against a deliberate edge, baseline, or column. Check label alignment, input and button alignment, and icon centring. Look for uneven offsets or steps that appear only when content wraps or columns stack. |
| Size and proportions | Compare widths, heights, padding, and icon sizes among controls that serve the same role. Fit each control to its content and use the shared sizing tokens. Flag squeezed fields, oversized secondary controls, visually uneven peers, and wrapped labels that crowd their neighbours. Preserve hierarchy, legibility, and the product's touch-target requirements. |

Start with the rendered view at the intended scale. The visual check catches odd placement and awkward proportions that an overflow scan can miss. For findings, name the controls and state, capture the affected area, and measure the relevant gap, alignment offset, size, or overlap when it clarifies the defect. Use a hit test if another element may cover a target. Treat measurements as evidence alongside the design tokens and intended component behaviour.

After a fix, reopen the same state at the same viewport and check the wider or narrower layout for regressions. Record any layout or state you could not render as unverified. For focused edits, keep the check to the affected controls and neighbouring content.
