// ════════════════════════════════════════════════════════
//  Variables to Text Styles — Figma Plugin (code.ts)
// ════════════════════════════════════════════════════════

figma.showUI(__html__, { width: 340, height: 620 });

// ── Init ─────────────────────────────────────────────
async function init() {
  try {
    const collections = await figma.variables.getLocalVariableCollectionsAsync();
    const allVars = await figma.variables.getLocalVariablesAsync();

    // Only show collections that contain at least one STRING variable (fontFamily indicator)
    const collectionsData = collections
      .filter(c => allVars.some(v => v.variableCollectionId === c.id && v.resolvedType === 'STRING'))
      .map(c => ({ id: c.id, name: c.name }));

    figma.ui.postMessage({ type: 'init-data', collections: collectionsData });
  } catch (err: any) {
    figma.ui.postMessage({ type: 'init-error', error: err?.message || String(err) });
  }
}

init();

// ── Resolve VARIABLE_ALIAS chains ────────────────────
async function resolveValue(variable: Variable, modeId: string): Promise<string | number> {
  let val = variable.valuesByMode[modeId];
  // Walk alias chain until we get a primitive
  while (val && typeof val === 'object' && 'type' in val && (val as any).type === 'VARIABLE_ALIAS') {
    const aliasedVar = await figma.variables.getVariableByIdAsync((val as any).id);
    if (!aliasedVar) return '?';
    val = aliasedVar.valuesByMode[modeId] ?? aliasedVar.valuesByMode[Object.keys(aliasedVar.valuesByMode)[0]];
  }
  return val as string | number;
}

// ── Interfaces ───────────────────────────────────────
interface TypographicToken {
  name: string;
  variables: {
    family?: Variable;
    size?: Variable;
    weight?: Variable;
    lineheight?: Variable;
    letterspacing?: Variable;
  };
}

// ── Message handler ──────────────────────────────────
figma.ui.onmessage = async (msg: any) => {

  // ───── Retry init ─────
  if (msg.type === 'retry-init') {
    await init();
    return;
  }

  // ───── Close ─────
  if (msg.type === 'close') {
    figma.closePlugin();
    return;
  }

  // ───── Provide variable leaf names for a collection ─────
  if (msg.type === 'request-variables') {
    try {
      const allVars = await figma.variables.getLocalVariablesAsync();
      const collVars = allVars.filter(v => v.variableCollectionId === msg.collectionId);

      // Extract unique leaf names (last segment after /)
      const leafSet = new Set<string>();
      const leafNames: { id: string; name: string; leafName: string }[] = [];

      for (const v of collVars) {
        if (!v.name.includes('/')) continue;
        const parts = v.name.split('/');
        const leaf = parts[parts.length - 1];
        if (!leafSet.has(leaf.toLowerCase())) {
          leafSet.add(leaf.toLowerCase());
          leafNames.push({ id: v.id, name: v.name, leafName: leaf });
        }
      }

      figma.ui.postMessage({ type: 'collection-variables', leafNames });
    } catch (err: any) {
      figma.ui.postMessage({ type: 'init-error', error: err?.message || String(err) });
    }
    return;
  }

  // ───── Preview ─────
  if (msg.type === 'request-preview') {
    const { collectionId, mapping } = msg;

    try {
      const allVars = await figma.variables.getLocalVariablesAsync();
      const collVars = allVars.filter(v => v.variableCollectionId === collectionId);

      // Group by prefix (everything before last /)
      const groups: { [groupName: string]: Variable[] } = {};
      for (const v of collVars) {
        if (!v.name.includes('/')) continue;
        const parts = v.name.split('/');
        parts.pop();
        const groupName = parts.join('/');
        if (!groups[groupName]) groups[groupName] = [];
        groups[groupName].push(v);
      }

      const validTokens: any[] = [];
      const invalidTokens: any[] = [];

      const existingStyles = await figma.getLocalTextStylesAsync();
      const existingNames = new Set(existingStyles.map(s => s.name));

      for (const groupName of Object.keys(groups).sort()) {
        const vars = groups[groupName];
        const token: TypographicToken = { name: groupName, variables: {} };

        for (const v of vars) {
          const leaf = v.name.split('/').pop()!.toLowerCase();
          if (leaf === mapping.family) token.variables.family = v;
          else if (leaf === mapping.size) token.variables.size = v;
          else if (leaf === mapping.weight) token.variables.weight = v;
          else if (leaf === mapping.lineheight) token.variables.lineheight = v;
          else if (leaf === mapping.letterspacing) token.variables.letterspacing = v;
        }

        const missing: string[] = [];
        if (!token.variables.family) missing.push('family');
        if (!token.variables.size) missing.push('size');
        if (!token.variables.weight) missing.push('weight');
        if (!token.variables.lineheight) missing.push('lineheight');
        if (!token.variables.letterspacing) missing.push('letterspacing');

        if (missing.length === 0) {
          // Resolve values from the first mode for preview (follow VARIABLE_ALIAS chains)
          const firstModeId = Object.keys(token.variables.family!.valuesByMode)[0];

          const [familyVal, sizeVal, weightVal, lhVal, lsVal] = await Promise.all([
            resolveValue(token.variables.family!, firstModeId),
            resolveValue(token.variables.size!, firstModeId),
            resolveValue(token.variables.weight!, firstModeId),
            resolveValue(token.variables.lineheight!, firstModeId),
            resolveValue(token.variables.letterspacing!, firstModeId),
          ]);

          const resolvedPreview = `${familyVal} · ${weightVal} · ${sizeVal}px · ${lhVal} leading · ${lsVal} tracking`;

          validTokens.push({
            name: groupName,
            resolvedPreview,
            // Separate values so the UI can draw each style in its own type.
            values: { family: familyVal, size: sizeVal, weight: weightVal, lineheight: lhVal, letterspacing: lsVal },
            exists: existingNames.has(groupName),
            familyId: token.variables.family!.id,
            sizeId: token.variables.size!.id,
            weightId: token.variables.weight!.id,
            lineheightId: token.variables.lineheight!.id,
            letterspacingId: token.variables.letterspacing!.id,
          });
        } else {
          invalidTokens.push({ name: groupName, missing });
        }
      }

      const conflictsCount = validTokens.filter(t => t.exists).length;

      // requestId lets the UI ignore an answer to a mapping it has already changed.
      figma.ui.postMessage({ type: 'preview-results', validTokens, invalidTokens, conflictsCount, requestId: msg.requestId });
    } catch (err: any) {
      figma.ui.postMessage({ type: 'init-error', error: err?.message || String(err) });
    }
    return;
  }

  // ───── Generate styles ─────
  if (msg.type === 'generate') {
    const { tokens, conflictOption } = msg;

    if (!tokens || tokens.length === 0) {
      figma.ui.postMessage({
        type: 'generation-result',
        created: 0, updated: 0, skipped: 0, failed: 0, failedDetails: []
      });
      return;
    }

    const existingStyles = await figma.getLocalTextStylesAsync();
    let created = 0;
    let updated = 0;
    let skipped = 0;
    let failed = 0;
    const failedDetails: { name: string; reason: string }[] = [];
    const tokenResults: { name: string; status: string }[] = [];

    // Progress counts only the styles that will actually be written, not the ones kept.
    const total = conflictOption === 'skip'
      ? tokens.filter((t: any) => !existingStyles.some(s => s.name === t.name)).length
      : tokens.length;
    let done = 0;
    for (const tokenData of tokens) {
      try {
        let style = existingStyles.find(s => s.name === tokenData.name);

        if (style && conflictOption === 'skip') {
          skipped++;
          tokenResults.push({ name: tokenData.name, status: 'skipped' });
          continue;
        }

        done++;
        figma.ui.postMessage({ type: 'generation-progress', done, total });

        let isNew = false;
        if (!style) {
          style = figma.createTextStyle();
          style.name = tokenData.name;
          isNew = true;
        }

        // Fetch all 5 variables
        const [familyVar, sizeVar, weightVar, lhVar, lsVar] = await Promise.all([
          figma.variables.getVariableByIdAsync(tokenData.familyId),
          figma.variables.getVariableByIdAsync(tokenData.sizeId),
          figma.variables.getVariableByIdAsync(tokenData.weightId),
          figma.variables.getVariableByIdAsync(tokenData.lineheightId),
          figma.variables.getVariableByIdAsync(tokenData.letterspacingId),
        ]);

        if (!familyVar || !sizeVar || !weightVar || !lhVar || !lsVar) {
          failed++;
          failedDetails.push({ name: tokenData.name, reason: 'One of its variables no longer exists. Check the collection and run again.' });
          continue;
        }

        // Load font from first mode values (resolve aliases)
        const firstModeId = Object.keys(familyVar.valuesByMode)[0];
        const familyVal = String(await resolveValue(familyVar, firstModeId));
        const weightVal = String(await resolveValue(weightVar, firstModeId));

        try {
          await figma.loadFontAsync({ family: familyVal, style: weightVal });
        } catch {
          // Fallback to Inter Regular so binding can still succeed
          try {
            await figma.loadFontAsync({ family: 'Inter', style: 'Regular' });
          } catch {
            failed++;
            failedDetails.push({ name: tokenData.name, reason: `${familyVal} ${weightVal} isn't available in this file. Install the font and run again.` });
            continue;
          }
        }

        // Bind variables to style
        style.setBoundVariable('fontFamily', familyVar);
        style.setBoundVariable('fontSize', sizeVar);
        style.setBoundVariable('fontWeight', weightVar);
        style.setBoundVariable('lineHeight', lhVar);
        style.setBoundVariable('letterSpacing', lsVar);

        if (isNew) {
          created++;
          tokenResults.push({ name: tokenData.name, status: 'created' });
        } else {
          updated++;
          tokenResults.push({ name: tokenData.name, status: 'updated' });
        }

      } catch (err: any) {
        failed++;
        failedDetails.push({ name: tokenData.name, reason: err?.message || 'Figma could not write this style. Run again.' });
      }
    }

    figma.ui.postMessage({
      type: 'generation-result',
      created, updated, skipped, failed, failedDetails, tokenResults,
    });
  }
};
