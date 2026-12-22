import slugify from 'slugify';

// Keep in step with next.chrismcleod.dev/config/identity and helpers/shared-utils.
export function slug(text) {
  return slugify(text.replace(/[/\\]+/g, '-'), {
    replacement: '-',
    remove: /[#,&,+()$~%.'":*?<>{}]/g,
    lower: true,
  });
}

export function postFields(draft) {
  return {
    id: draft.id,
    title: draft.title.trim(),
    tags: [...new Set(draft.tags.split(',').map(tag => slug(tag.trim())).filter(Boolean))],
    date: draft.date || new Date().toISOString(),
    description: draft.description.trim(),
    content: draft.content,
  };
}

export function downloadDraft(draft) {
  const { content, ...fields } = postFields(draft);
  if (!fields.description) delete fields.description;
  // JSON-quoted scalars and arrays are valid YAML, even for multiline descriptions.
  const yaml = Object.entries(fields).map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join('\n');
  const file = new Blob([`---\n${yaml}\n---\n\n${content}`], { type: 'text/markdown;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = `${fields.date.slice(0, 10)}-${slug(fields.title) || 'draft'}.md`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
