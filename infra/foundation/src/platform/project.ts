import * as gcp from '@pulumi/gcp';
import * as pulumi from '@pulumi/pulumi';
import * as random from '@pulumi/random';
import { billingAccountId, organization } from '../organization.ts';
import { ownQuotaServices } from '../projects.ts';

/** The random suffix of the platform project ID. */
const platformProjectSuffix = new random.RandomId('platform-project-suffix', { byteLength: 4 });

/**
 * For organization-level things that every solution uses, unlike the root project, which only
 * the bootstrap stack fills: the shared cluster the solutions run in, and what serves them.
 */
export const platformProject = new gcp.organizations.Project(
  'platform',
  {
    name: 'Platform',
    projectId: pulumi.interpolate`ms-platform-${platformProjectSuffix.hex}`,
    orgId: organization.orgId,
    billingAccount: billingAccountId,
    deletionPolicy: 'PREVENT',
  },
  { protect: true },
);

// Counts requests against the platform project itself, rather than the caller's project
export const provider = new gcp.Provider('platform', {
  project: platformProject.projectId,
  billingProject: platformProject.projectId,
  userProjectOverride: true,
});

export const ownQuota = ownQuotaServices('platform', platformProject);
