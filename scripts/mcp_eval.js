(() => {
  const container = document.querySelector('.fixtures-container');
  if (!container) {
    return { error: 'fixtures container not found' };
  }

  const getRect = (el) => (el ? el.getBoundingClientRect() : null);
  const items = Array.from(container.querySelectorAll('.fixture-group, .scene-column'))
    .map(el => ({ el, rect: getRect(el) }))
    .filter(item => item.rect && item.rect.height > 0);

  items.sort((a, b) => {
    if (Math.abs(a.rect.top - b.rect.top) > 1) {
      return a.rect.top - b.rect.top;
    }
    return a.rect.left - b.rect.left;
  });

  const rows = [];
  const tolerance = 12;

  items.forEach(item => {
    const lastRow = rows[rows.length - 1];
    if (!lastRow || Math.abs(item.rect.top - lastRow.top) > tolerance) {
      rows.push({ top: item.rect.top, elements: [item.el] });
    } else {
      lastRow.elements.push(item.el);
    }
  });

  const describeRow = (row, index) => ({
    index,
    top: Math.round(row.top),
    elements: row.elements.map(el => {
      const rect = getRect(el);
      if (el.classList.contains('fixture-group')) {
        const name = el.querySelector('.fixture-name')?.textContent?.trim() || 'unknown';
        const header = el.querySelector('.fixture-header');
        const headerRect = getRect(header);
        const fadersRow = el.querySelector('.faders-row');
        const fadersRowRect = getRect(fadersRow);
        const track = el.querySelector('.fader-track-container');
        const trackRect = getRect(track);
        const slots = Array.from(el.querySelectorAll('.fader-track-container'));
        const tracks = slots.map(s => getRect(s)?.height || null);
        return {
          type: 'fixture',
          name,
          totalHeight: Math.round(rect.height),
          headerHeight: headerRect ? Math.round(headerRect.height) : null,
          fadersRowHeight: fadersRowRect ? Math.round(fadersRowRect.height) : null,
          firstTrackHeight: trackRect ? Math.round(trackRect.height) : null,
          tracks,
          contentGap: (fadersRowRect && trackRect) ? Math.round(fadersRowRect.height - trackRect.height) : null
        };
      } else {
        const buttons = Array.from(el.querySelectorAll('.scene-button'));
        const firstButtonRect = getRect(buttons[0]);
        return {
          type: 'scene-column',
          buttonsCount: buttons.length,
          totalHeight: Math.round(rect.height),
          firstButtonHeight: firstButtonRect ? Math.round(firstButtonRect.height) : null
        };
      }
    })
  });

  const describedRows = rows.map(describeRow);
  return {
    rows: describedRows,
    targetRow: describedRows[2] || null,
    targetRowNames: describedRows[2]?.elements.filter(el => el.type === 'fixture').map(el => el.name) || []
  };
})()
