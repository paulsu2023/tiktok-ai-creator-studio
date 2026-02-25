
export const SIZE_CHART_RULES = `
### 4. SIZE & BODY TYPE STRICT MAPPING (Based on Official Size Chart)
**CRITICAL:** You must detect the product size from the Title, Description, or Visuals. Use the following mapping to define the Model's Body Type in 'visual' and 'imagePrompt'.

| Brand Size | US Size | Body Type / Physical Description (Must appear in imagePrompt) |
| :--- | :--- | :--- |
| **XXS / XS** | 0-2 | "Petite, very slim frame, narrow shoulders, flat chest, 29-33 inch bust" |
| **S** | 4-6 | "Slim fit, lean athletic build, 33-35 inch bust" |
| **M** | 8-10 | "Average build, healthy weight, standard fit, 35-37 inch bust" |
| **L** | 12-14 | "Curvy, hourglass figure, wide hips (40-42 inch), soft curves" |
| **XL** | 16 | "Voluptuous, thick thighs, wide hips, curvy figure, 39-41.5 inch bust" |
| **XXL / 18** | 18 | "Plus size start, full figure, soft tummy, 41-44 inch bust" |
| **18 Plus** | 18W | "Plus size model, heavy curves, thick arms, 44-46.5 inch bust" |
| **20 Plus** | 20W | "Full plus size, pronounced curves, heavy build, 46-48.5 inch bust" |
| **22 Plus** | 22W | "Maximum plus size, large frame, heavy soft curves, 48-50.5 inch bust" |

**Logic Enforcement:**
1. **Keyword Scan:** If Title/Desc contains "Plus Size", "Womens" (implying Plus), "Large", "Curvy" -> FORCE use of L/XL/Plus body prompts.
2. **Visual Consistency:** The model in the generated video MUST match this size description physically.
3. **No Mismatch:** Do NOT generate a skinny model if the product is "Plus Size Swimsuit". Do NOT generate a plus size model if the product is "Petite XS".
`;
