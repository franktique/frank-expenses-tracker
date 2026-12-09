/**
 * Marks our own 401s, to tell them apart from a provider's. Apart from
 * session.ts so that the browser does not load the signing code.
 */
export const SESSION_REQUIRED_HEADER = 'X-Session-Required';
