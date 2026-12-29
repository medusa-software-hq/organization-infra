// The organization, as Google Cloud and Cloud Identity know it, for the stacks to refer to

/** The organization's number, which stays the same when its domain changes. */
export const organizationNumber = '773468735623';

/** The organization's internet domain, which is also its Cloud Identity account's primary one. */
export const organizationDomain = 'medusa-labs.top';

/** The group of the organization's administrators. */
export const organizationAdminsGroup = `group:gcp-organization-admins@${organizationDomain}`;
