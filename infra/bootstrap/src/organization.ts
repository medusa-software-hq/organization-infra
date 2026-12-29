import { organizationDomain, organizationNumber } from '@medusa/infra-common/organization';
import * as gcp from '@pulumi/gcp';

export { organizationAdminsGroup, organizationDomain } from '@medusa/infra-common/organization';

/** The default location for regional resources. */
export const primaryLocation = 'europe-central2';

/** The super admin, reserved for the initial bootstrap and break-glass. */
export const superAdmin = `user:admin@${organizationDomain}`;

/** The GCP organization. */
export const organization = gcp.organizations.getOrganizationOutput({
  organization: organizationNumber,
});

/** The primary billing account. */
export const billingAccount = gcp.organizations.getBillingAccountOutput({
  displayName: 'My Billing Account',
  open: true,
  lookupProjects: false,
});
