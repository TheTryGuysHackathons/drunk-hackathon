export function parseProblemLines(text: string) {
  const rows = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (rows.length === 0) throw new Error('Add at least one problem.');
  return rows.map((line, index) => {
    const match = line.match(/^(?:(.*?)\s*[|\t]\s*)?(https:\/\/(?:www\.)?leetcode\.com\/problems\/[a-zA-Z0-9-]+\/?(?:[?#].*)?)$/);
    if (!match) throw new Error(`Line ${index + 1}: use a LeetCode problem URL, or Title | URL.`);
    const url = new URL(match[2]);
    const title = match[1]?.trim() || url.pathname.split('/').filter(Boolean).at(-1)!.split('-').map((word) => word[0].toUpperCase() + word.slice(1)).join(' ');
    if (title.length > 160) throw new Error(`Line ${index + 1}: title must be 160 characters or fewer.`);
    return { title, url: `https://leetcode.com${url.pathname.replace(/\/$/, '').toLowerCase()}/` };
  });
}
