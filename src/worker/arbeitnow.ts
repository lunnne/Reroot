import { z } from 'zod';
import { ServiceIssue } from './ai';
const row = z.object({
  title: z.string(),
  company_name: z.string(),
  url: z.url({ protocol: /^https$/ }),
  location: z.string(),
  description: z.string(),
});
const data = z.object({ data: z.array(row).max(1000) });
export function filterFeed(raw: unknown, keywords: string, location: string) {
  const seen = new Set<string>();
  const result = [];
  for (const item of data.parse(raw).data) {
    if (
      seen.has(item.url) ||
      !item.location.toLowerCase().includes(location.toLowerCase())
    )
      continue;
    const excerpt = item.description
      .replace(/<[^>]*>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const haystack = (
      item.title +
      ' ' +
      item.company_name +
      ' ' +
      excerpt
    ).toLowerCase();
    if (
      !keywords
        .toLowerCase()
        .split(/\s+/)
        .every((word) => haystack.includes(word))
    )
      continue;
    seen.add(item.url);
    result.push({
      title: item.title,
      company: item.company_name,
      url: item.url,
      location: item.location,
      excerpt: excerpt.slice(0, 480),
    });
    if (result.length >= 25) break;
  }
  return result;
}
export async function discover(keywords: string, location: string) {
  try {
    const response = await fetch(
      'https://www.arbeitnow.com/api/job-board-api',
      { redirect: 'error', signal: AbortSignal.timeout(10000) },
    );
    if (!response.ok) throw new Error();
    const reader = response.body?.getReader();
    if (!reader) throw new Error();
    const decoder = new TextDecoder();
    let size = 0,
      body = '';
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > 4000000) {
        await reader.cancel();
        throw new Error();
      }
      body += decoder.decode(part.value, { stream: true });
    }
    return {
      collected: new Date().toISOString(),
      items: filterFeed(
        JSON.parse(body + decoder.decode()),
        keywords,
        location,
      ),
    };
  } catch {
    throw new ServiceIssue('SOURCE_UNAVAILABLE', 502);
  }
}
