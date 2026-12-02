import type { FastifyReply } from 'fastify';

/** A route on its way out (D01-06). Headers follow RFC 9745 (Deprecation), RFC 8594 (Sunset) and RFC 8288 (Link). */
export interface DeprecationNotice { deprecatedAt: Date; sunsetAt: Date; link: string }
export function addDeprecationHeaders(reply: FastifyReply, n: DeprecationNotice): void {
  if (!(n.sunsetAt.getTime() > n.deprecatedAt.getTime())) throw new Error('sunset must come after deprecation');
  if (!/^https:\/\/[^\s<>"]+$/.test(n.link)) throw new Error('deprecation link must be an https URL');
  reply.header('deprecation', `@${Math.floor(n.deprecatedAt.getTime() / 1000)}`);
  reply.header('sunset', n.sunsetAt.toUTCString());
  reply.header('link', `<${n.link}>; rel="deprecation"; type="text/html"`);
}
