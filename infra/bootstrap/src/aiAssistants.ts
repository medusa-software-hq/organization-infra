import * as gcp from '@pulumi/gcp';
import * as pulumi from '@pulumi/pulumi';
import { roleSlug } from './access.ts';
import { foundationProvisioner } from './foundation.ts';
import { organization } from './organization.ts';
import { cloudAssetApi, iamApi, iamCredentialsApi, rootProject } from './rootProject.ts';

/**
 * What an AI assistant may do: see the whole organization, its structure, IAM, resources'
 * metadata, logs and metrics, and change nothing. Neither secrets' values nor what's inside
 * buckets' objects and BigQuery's tables, so not the stacks' Pulumi state either.
 *
 * `roles/viewer` is left out on purpose: by default, Cloud Storage and BigQuery let a project's
 * viewers read the contents of its buckets and datasets.
 */
const aiAssistantRoles = [
  // The organization, its folders and projects
  'roles/browser',
  // IAM policies, and lists of nearly everything, including buckets' objects; also all logs, Data
  // Access audit logs included
  'roles/iam.securityReviewer',
  // Every resource's configuration, as Cloud Asset Inventory has it
  'roles/cloudasset.viewer',
  'roles/logging.viewer',
  'roles/monitoring.viewer',
  // What's in the shared cluster, though not its secrets
  'roles/container.viewer',
  'roles/storage.bucketViewer',
  'roles/bigquery.metadataViewer',
  // Counting requests against the project they're about, where the API is on, rather than the root
  'roles/serviceusage.serviceUsageConsumer',
];

/** Declares an AI assistant's own service account, so that one can be cut off without the others. */
function aiAssistant(name: string, displayName: string): gcp.serviceaccount.Account {
  const account = new gcp.serviceaccount.Account(
    `ai-assistant-${name}`,
    {
      project: rootProject.projectId,
      accountId: `ai-assistant-${name}`,
      displayName: `AI Assistant: ${displayName}`,
    },
    { dependsOn: [iamApi, cloudAssetApi] },
  );

  const member = pulumi.interpolate`serviceAccount:${account.email}`;

  for (const role of aiAssistantRoles) {
    new gcp.organizations.IAMMember(`ai-assistant-${name}-${roleSlug(role)}`, {
      orgId: organization.orgId,
      role,
      member,
    });
  }

  return account;
}

/**
 * Declares the service account of an AI assistant's broker, which exchanges the assistant's API
 * key for short-lived access tokens of the assistant's own account, and of no other. Which pods act
 * as it is up to the foundation, which declares the cluster they run in.
 */
function aiBroker(
  name: string,
  displayName: string,
  assistant: gcp.serviceaccount.Account,
): gcp.serviceaccount.Account {
  const broker = new gcp.serviceaccount.Account(
    `ai-broker-${name}`,
    {
      project: rootProject.projectId,
      accountId: `ai-broker-${name}`,
      displayName: `AI Broker: ${displayName}`,
    },
    { dependsOn: [iamApi, iamCredentialsApi] },
  );

  // Despite its name, it isn't only for workload identity: it lets the broker issue the
  // assistant's tokens, but not sign as it, which `roles/iam.serviceAccountTokenCreator` would
  new gcp.serviceaccount.IAMMember(`ai-broker-${name}-assistant-tokens`, {
    serviceAccountId: assistant.name,
    role: 'roles/iam.workloadIdentityUser',
    member: pulumi.interpolate`serviceAccount:${broker.email}`,
  });

  // Lets the foundation decide who may act as the broker, by the account's own IAM policy
  new gcp.serviceaccount.IAMMember(`ai-broker-${name}-foundation-provisioner-admin`, {
    serviceAccountId: broker.name,
    role: 'roles/iam.serviceAccountAdmin',
    member: pulumi.interpolate`serviceAccount:${foundationProvisioner.email}`,
  });

  return broker;
}

/** What Claude acts as in Google Cloud. */
export const claudeAssistant = aiAssistant('claude', 'Claude');

/** What Claude's broker acts as. */
export const claudeBroker = aiBroker('claude', 'Claude', claudeAssistant);
