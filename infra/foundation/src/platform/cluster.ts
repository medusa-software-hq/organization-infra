import * as gcp from '@pulumi/gcp';
import * as pulumi from '@pulumi/pulumi';
import { primaryLocation } from '../organization.ts';
import { containerApi, iamApi } from './apis.ts';
import { clusterNodeTag, network, secondaryRangeNames, subnetwork } from './network.ts';
import { platformProject, provider } from './project.ts';

/** The cluster's one zone: a zonal cluster's management fee is what GKE's free tier covers. */
const clusterZone = `${primaryLocation}-a`;

/** What the nodes run as, instead of the Compute Engine default service account. */
export const clusterNode = new gcp.serviceaccount.Account(
  'platform-cluster-node',
  {
    project: platformProject.projectId,
    accountId: 'cluster-node',
    displayName: 'Cluster node',
  },
  { provider, dependsOn: [iamApi] },
);

export const clusterNodeMember = pulumi.interpolate`serviceAccount:${clusterNode.email}`;

// Lets the nodes write their logs and metrics; solutions grant it their image registries
new gcp.projects.IAMMember(
  'platform-cluster-node-default',
  {
    project: platformProject.projectId,
    role: 'roles/container.defaultNodeServiceAccount',
    member: clusterNodeMember,
  },
  { provider },
);

/**
 * The cluster every solution runs in, each environment in its own namespace. Its nodes are
 * private, and its control plane is reached only through its DNS endpoint, which IAM guards.
 */
export const cluster = new gcp.container.Cluster(
  'platform',
  {
    project: platformProject.projectId,
    name: 'platform',
    location: clusterZone,
    network: network.id,
    subnetwork: subnetwork.id,
    networkingMode: 'VPC_NATIVE',
    ipAllocationPolicy: {
      clusterSecondaryRangeName: secondaryRangeNames.pods,
      servicesSecondaryRangeName: secondaryRangeNames.services,
    },
    datapathProvider: 'ADVANCED_DATAPATH',
    privateClusterConfig: { enablePrivateNodes: true },
    controlPlaneEndpointsConfig: {
      dnsEndpointConfig: { allowExternalTraffic: true },
      ipEndpointsConfig: { enabled: false },
    },
    releaseChannel: { channel: 'REGULAR' },
    workloadIdentityConfig: {
      workloadPool: pulumi.interpolate`${platformProject.projectId}.svc.id.goog`,
    },
    gatewayApiConfig: { channel: 'CHANNEL_STANDARD' },
    // Mounts Secret Manager's secrets into pods as files, as their Workload Identity may read
    // them, and refreshes the files when a new version is added
    secretManagerConfig: {
      enabled: true,
      rotationConfig: { enabled: true, rotationInterval: '120s' },
    },
    // The Gateway controller needs it
    addonsConfig: { httpLoadBalancing: { disabled: false } },
    // Upgrades restart the one node, so they happen at weekend nights
    maintenancePolicy: {
      recurringWindow: {
        startTime: '2026-12-12T00:00:00Z',
        endTime: '2026-12-12T08:00:00Z',
        recurrence: 'FREQ=WEEKLY;BYDAY=SA,SU',
      },
    },
    // Within Cloud Logging's free allotment; managed Prometheus would take the node's memory
    loggingConfig: { enableComponents: ['SYSTEM_COMPONENTS', 'WORKLOADS'] },
    monitoringConfig: {
      enableComponents: ['SYSTEM_COMPONENTS'],
      managedPrometheus: { enabled: false },
    },
    // The node pool is declared on its own, so it can change without recreating the cluster
    removeDefaultNodePool: true,
    initialNodeCount: 1,
    deletionProtection: true,
  },
  { provider, dependsOn: [containerApi], protect: true },
);

/**
 * The cluster's one node. Spot, at about a third of the price, as the solutions are internal
 * tools: Google may stop it at any time, and GKE brings it back once Spot capacity is available.
 * An e2-standard-2, with 2 whole vCPUs and 8 GB, as GKE's own pods took most of an e2-medium's;
 * one bigger node costs what a second small one would, without a second copy of GKE's pods.
 */
new gcp.container.NodePool(
  'platform-spot',
  {
    project: platformProject.projectId,
    name: 'spot',
    cluster: cluster.name,
    location: clusterZone,
    nodeCount: 1,
    nodeConfig: {
      machineType: 'e2-standard-2',
      diskType: 'pd-balanced',
      diskSizeGb: 30,
      spot: true,
      serviceAccount: clusterNode.email,
      oauthScopes: ['https://www.googleapis.com/auth/cloud-platform'],
      tags: [clusterNodeTag],
      workloadMetadataConfig: { mode: 'GKE_METADATA' },
      shieldedInstanceConfig: { enableSecureBoot: true, enableIntegrityMonitoring: true },
    },
    management: { autoRepair: true, autoUpgrade: true },
    // A second node comes up before the first goes away, keeping the solutions up during upgrades
    upgradeSettings: { maxSurge: 1, maxUnavailable: 0 },
  },
  { provider },
);

/** The label and taint of the nodes GKE Sandbox runs pods on; the default pool can't be one. */
export const sandboxRuntime = 'gvisor';

/**
 * The nodes that run untrusted code, like coding agents' sandboxes, as pods of the `gvisor`
 * runtime class, each in a kernel of its own; GKE taints them so nothing else runs there. None run
 * while no such pod waits: the autoscaler starts one when one does, which takes a minute or two,
 * and takes it away about ten minutes after the last such pod went. Spot, as the solutions' node
 * is, and an e2-standard-2, whose 2 whole vCPUs and 8 GB fit a few sandboxes.
 */
new gcp.container.NodePool(
  'platform-sandbox',
  {
    project: platformProject.projectId,
    name: 'sandbox',
    cluster: cluster.name,
    location: clusterZone,
    initialNodeCount: 0,
    autoscaling: { minNodeCount: 0, maxNodeCount: 1 },
    nodeConfig: {
      machineType: 'e2-standard-2',
      imageType: 'COS_CONTAINERD',
      diskType: 'pd-balanced',
      diskSizeGb: 50,
      spot: true,
      sandboxConfig: { sandboxType: sandboxRuntime },
      serviceAccount: clusterNode.email,
      oauthScopes: ['https://www.googleapis.com/auth/cloud-platform'],
      tags: [clusterNodeTag],
      workloadMetadataConfig: { mode: 'GKE_METADATA' },
      shieldedInstanceConfig: { enableSecureBoot: true, enableIntegrityMonitoring: true },
    },
    management: { autoRepair: true, autoUpgrade: true },
    // While no node runs, an upgrade has nothing to keep up
    upgradeSettings: { maxSurge: 1, maxUnavailable: 0 },
  },
  { provider },
);
