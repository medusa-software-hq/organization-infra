import * as gcp from '@pulumi/gcp';
import * as pulumi from '@pulumi/pulumi';
import { bootstrapStateBucketName } from './bootstrap.ts';
import {
  foundationProvisioner,
  foundationReader,
  foundationStateBucket,
  foundationStateBucketName,
} from './foundation.ts';
import { organization, organizationAdminsGroup, superAdmin } from './organization.ts';

/** The service agent of Privileged Access Manager, shared by the whole organization. */
const pamServiceAgent = new gcp.iam.WorkloadIdentityServiceAgent('pam', {
  parent: pulumi.interpolate`organizations/${organization.orgId}/locations/global/serviceProducers/privilegedaccessmanager.googleapis.com`,
});

/** The permission for Privileged Access Manager to create and revoke grants. */
const pamServiceAgentRole = new gcp.organizations.IAMMember(
  'pam-service-agent',
  {
    orgId: organization.orgId,
    role: 'roles/privilegedaccessmanager.serviceAgent',
    member: pulumi.interpolate`serviceAccount:service-org-${organization.orgId}@gcp-sa-pam.iam.gserviceaccount.com`,
  },
  { dependsOn: [pamServiceAgent] },
);

/** The condition limiting a role to a bucket and its objects. */
function bucketCondition(bucketName: pulumi.Output<string>): pulumi.Output<string> {
  return pulumi.interpolate`resource.name == "projects/_/buckets/${bucketName}" || resource.name.startsWith("projects/_/buckets/${bucketName}/")`;
}

/** The roles for administering the organization by hand, besides access to the state buckets. */
const manualAdministrationRoles = [
  'roles/privilegedaccessmanager.admin',
  'roles/iam.securityAdmin',
  'roles/resourcemanager.projectMover',
  'roles/billing.viewer',
  'roles/serviceusage.serviceUsageAdmin',
  'roles/orgpolicy.policyAdmin',
  'roles/resourcemanager.tagAdmin',
  'roles/iam.serviceAccountAdmin',
  'roles/iam.workloadIdentityPoolAdmin',
];

/** The condition limiting a role to the buckets holding the Pulumi state of both stacks. */
const stateBucketsCondition = pulumi.interpolate`${bucketCondition(bootstrapStateBucketName)} || ${bucketCondition(foundationStateBucketName)}`;

/** Temporary elevation for administering the organization by hand, including applying this stack. */
new gcp.privilegedaccessmanager.Entitlement(
  'manual-administration',
  {
    parent: pulumi.interpolate`organizations/${organization.orgId}`,
    location: 'global',
    entitlementId: 'manual-administration',
    eligibleUsers: [{ principals: [organizationAdminsGroup] }],
    privilegedAccess: {
      gcpIamAccess: {
        resourceType: 'cloudresourcemanager.googleapis.com/Organization',
        resource: pulumi.interpolate`//cloudresourcemanager.googleapis.com/organizations/${organization.orgId}`,
        roleBindings: [
          ...manualAdministrationRoles.map((role) => ({ role })),
          { role: 'roles/storage.admin', conditionExpression: stateBucketsCondition },
        ],
      },
    },
    maxRequestDuration: `${60 * 60}s`,
    requesterJustificationConfig: { unstructured: {} },
    // The organization admins hold its roles permanently, so it can be deleted
    deletionPolicy: 'DELETE',
  },
  { dependsOn: [pamServiceAgentRole] },
);

/** The name part of a role, such as `iam-security-admin` for `roles/iam.securityAdmin`. */
function roleSlug(role: string): string {
  return role
    .replace(/^roles\//, '')
    .replaceAll('.', '-')
    .replaceAll(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

// The organization admins hold the manual administration roles permanently, replacing PAM
for (const role of manualAdministrationRoles) {
  new gcp.organizations.IAMMember(`organization-admins-${roleSlug(role)}`, {
    orgId: organization.orgId,
    role,
    member: organizationAdminsGroup,
  });
}

new gcp.organizations.IAMMember('organization-admins-storage-admin-state-buckets', {
  orgId: organization.orgId,
  role: 'roles/storage.admin',
  member: organizationAdminsGroup,
  condition: { title: 'Pulumi state buckets', expression: stateBucketsCondition },
});

/** The roles for applying the foundation. */
const automatedAdministrationRoles = [
  'roles/resourcemanager.folderAdmin',
  'roles/resourcemanager.projectCreator',
  'roles/billing.user',
  'roles/serviceusage.serviceUsageAdmin',
];

/** Temporary elevation for applying the foundation from its main branch. */
new gcp.privilegedaccessmanager.Entitlement(
  'automated-administration',
  {
    parent: pulumi.interpolate`organizations/${organization.orgId}`,
    location: 'global',
    entitlementId: 'automated-administration',
    eligibleUsers: [
      { principals: [pulumi.interpolate`serviceAccount:${foundationProvisioner.email}`] },
    ],
    privilegedAccess: {
      gcpIamAccess: {
        resourceType: 'cloudresourcemanager.googleapis.com/Organization',
        resource: pulumi.interpolate`//cloudresourcemanager.googleapis.com/organizations/${organization.orgId}`,
        roleBindings: automatedAdministrationRoles.map((role) => ({ role })),
      },
    },
    maxRequestDuration: `${30 * 60}s`,
    requesterJustificationConfig: { unstructured: {} },
  },
  { dependsOn: [pamServiceAgentRole] },
);

// The foundation provisioner holds the automated administration roles permanently, replacing PAM
for (const role of automatedAdministrationRoles) {
  new gcp.organizations.IAMMember(`organization-provisioner-${roleSlug(role)}`, {
    orgId: organization.orgId,
    role,
    member: pulumi.interpolate`serviceAccount:${foundationProvisioner.email}`,
  });
}

/** The sole holder of the organization admin role; other holders are removed. */
new gcp.organizations.IAMBinding('organization-admin', {
  orgId: organization.orgId,
  role: 'roles/resourcemanager.organizationAdmin',
  members: [superAdmin],
});

new gcp.organizations.IAMMember('organization-admins-viewer', {
  orgId: organization.orgId,
  role: 'roles/viewer',
  member: organizationAdminsGroup,
});

new gcp.organizations.IAMMember('organization-admins-browser', {
  orgId: organization.orgId,
  role: 'roles/browser',
  member: organizationAdminsGroup,
});

new gcp.organizations.IAMMember('organization-reader-viewer', {
  orgId: organization.orgId,
  role: 'roles/viewer',
  member: pulumi.interpolate`serviceAccount:${foundationReader.email}`,
});

/** Lets the foundation reader look up the organization itself, which viewers can't. */
new gcp.organizations.IAMMember('organization-reader-browser', {
  orgId: organization.orgId,
  role: 'roles/browser',
  member: pulumi.interpolate`serviceAccount:${foundationReader.email}`,
});

/** Lets the foundation reader see organization and folder IAM policies, which viewers can't. */
new gcp.organizations.IAMMember('organization-reader-security-reviewer', {
  orgId: organization.orgId,
  role: 'roles/iam.securityReviewer',
  member: pulumi.interpolate`serviceAccount:${foundationReader.email}`,
});

new gcp.organizations.IAMMember('organization-provisioner-viewer', {
  orgId: organization.orgId,
  role: 'roles/viewer',
  member: pulumi.interpolate`serviceAccount:${foundationProvisioner.email}`,
});

/** Lets the foundation provisioner look up the organization itself, which viewers can't. */
new gcp.organizations.IAMMember('organization-provisioner-browser', {
  orgId: organization.orgId,
  role: 'roles/browser',
  member: pulumi.interpolate`serviceAccount:${foundationProvisioner.email}`,
});

/** Lets the foundation provisioner see organization and folder IAM policies, which viewers can't. */
new gcp.organizations.IAMMember('organization-provisioner-security-reviewer', {
  orgId: organization.orgId,
  role: 'roles/iam.securityReviewer',
  member: pulumi.interpolate`serviceAccount:${foundationProvisioner.email}`,
});

new gcp.storage.BucketIAMMember('organization-reader-foundation-state', {
  bucket: foundationStateBucket.name,
  role: 'roles/storage.objectViewer',
  member: pulumi.interpolate`serviceAccount:${foundationReader.email}`,
});

new gcp.storage.BucketIAMMember('organization-provisioner-foundation-state', {
  bucket: foundationStateBucket.name,
  role: 'roles/storage.objectAdmin',
  member: pulumi.interpolate`serviceAccount:${foundationProvisioner.email}`,
});
