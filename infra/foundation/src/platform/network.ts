import * as gcp from '@pulumi/gcp';
import { primaryLocation } from '../organization.ts';
import { computeApi } from './apis.ts';
import { platformProject, provider } from './project.ts';

/** The platform's network; the organization policy leaves new projects without a default one. */
export const network = new gcp.compute.Network(
  'platform',
  {
    project: platformProject.projectId,
    name: 'platform',
    autoCreateSubnetworks: false,
    routingMode: 'REGIONAL',
  },
  { provider, dependsOn: [computeApi] },
);

/** The names of the subnet's secondary ranges, for the cluster's pods and services. */
export const secondaryRangeNames = { pods: 'pods', services: 'services' } as const;

/**
 * The subnet the cluster's nodes live in. Its nodes have no external IPs, so they reach Google's
 * APIs, the image registries included, through Private Google Access.
 */
export const subnetwork = new gcp.compute.Subnetwork(
  'platform',
  {
    project: platformProject.projectId,
    name: 'platform',
    network: network.id,
    region: primaryLocation,
    ipCidrRange: '10.0.0.0/20',
    secondaryIpRanges: [
      { rangeName: secondaryRangeNames.pods, ipCidrRange: '10.16.0.0/16' },
      { rangeName: secondaryRangeNames.services, ipCidrRange: '10.32.0.0/20' },
    ],
    privateIpGoogleAccess: true,
  },
  { provider },
);

/** The network tag of the cluster's nodes. */
export const clusterNodeTag = 'platform-cluster-node';

// The load balancer's health checks and proxies reach the pods from these ranges
new gcp.compute.Firewall(
  'platform-load-balancer-to-nodes',
  {
    project: platformProject.projectId,
    name: 'load-balancer-to-nodes',
    network: network.id,
    direction: 'INGRESS',
    sourceRanges: ['35.191.0.0/16', '130.211.0.0/22'],
    targetTags: [clusterNodeTag],
    allows: [{ protocol: 'tcp' }],
  },
  { provider },
);

const router = new gcp.compute.Router(
  'platform',
  {
    project: platformProject.projectId,
    name: 'platform',
    network: network.id,
    region: primaryLocation,
  },
  { provider },
);

/**
 * Lets the private nodes' pods reach the internet, for what Private Google Access doesn't cover,
 * like the keys IAP signs its tokens with, on `www.gstatic.com`.
 */
new gcp.compute.RouterNat(
  'platform',
  {
    project: platformProject.projectId,
    name: 'platform',
    router: router.name,
    region: primaryLocation,
    natIpAllocateOption: 'AUTO_ONLY',
    sourceSubnetworkIpRangesToNat: 'ALL_SUBNETWORKS_ALL_IP_RANGES',
    logConfig: { enable: true, filter: 'ERRORS_ONLY' },
  },
  { provider },
);
