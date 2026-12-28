// Slack shows messages over about 4,000 characters badly, so split before that.
const MAX_MESSAGE_LENGTH = 3800;

// Models write Markdown even when asked not to. Slack has its own format, and
// shows Markdown's markers literally.
export function toSlackText(markdown: string): string {
  // Odd pieces are code, which has to stay as it is.
  return markdown
    .split(/(```[\s\S]*?```|`[^`\n]*`)/)
    .map((piece, index) => (index % 2 ? piece : convert(piece)))
    .join('')
    .trim();
}

function convert(text: string): string {
  return (
    text
      .replace(/^[ \t]*(?:-{3,}|\*{3,}|_{3,})[ \t]*$/gm, '')
      .replace(
        /^#{1,6}[ \t]+(.+?)[ \t]*#*$/gm,
        (_, title) => `*${title.replace(/\*+/g, '')}*`
      )
      .replace(/^([ \t]*)[*-][ \t]+/gm, '$1• ')
      .replace(/\*\*\*(\S(?:.*?\S)?)\*\*\*/g, '*_$1_*')
      // Slack cannot nest bold, so drop any markers inside.
      .replace(
        /\*\*(\S(?:.*?\S)?)\*\*/g,
        (_, bold) => `*${bold.replace(/\*/g, '')}*`
      )
      // The same for a numbered heading already in Slack's format, such as
      // "*3. *Team* (Joe, 7-7)*".
      .replace(
        /^\*(\d+\. .*)\*$/gm,
        (_, heading) => `*${heading.replace(/\*/g, '')}*`
      )
      .replace(/~~(\S(?:.*?\S)?)~~/g, '~$1~')
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, '<$2|$1>')
      .replace(/\n{3,}/g, '\n\n')
  );
}

// Splits between paragraphs where possible, then lines, then words.
export function splitMessage(text: string, max = MAX_MESSAGE_LENGTH): string[] {
  const messages: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const window = rest.slice(0, max + 1);
    const cut =
      ['\n\n', '\n', ' ']
        .map((separator) => window.lastIndexOf(separator))
        .find((index) => index > max / 4) ?? max;
    messages.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  if (rest) messages.push(rest);
  return messages;
}
