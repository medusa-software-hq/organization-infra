import * as gcp from '@pulumi/gcp';
import { organizationDomain } from '../organization.ts';
import { computeApi, dnsApi, iapApi } from './apis.ts';
import { platformProject, provider } from './project.ts';

/** Where the solutions are served, as `<host>.<solution>.internal.medusa.software`. */
export const internalDomain = `internal.${organizationDomain}`;

/** The address of the one load balancer, which the shared Gateway takes by name. */
export const gatewayAddress = new gcp.compute.GlobalAddress(
  'platform-gateway',
  { project: platformProject.projectId, name: 'gateway', addressType: 'EXTERNAL' },
  { provider, dependsOn: [computeApi] },
);

/**
 * Delegated from the organization's Cloudflare zone, by NS records an admin adds there by hand,
 * so the solutions' DNS needs no Cloudflare token.
 */
export const internalZone = new gcp.dns.ManagedZone(
  'platform-internal',
  {
    project: platformProject.projectId,
    name: 'internal',
    dnsName: `${internalDomain}.`,
    description: 'Where the solutions are served, through the shared Gateway',
  },
  { provider, dependsOn: [dnsApi] },
);

// Names under no other record reach the Gateway. A solution's certificate puts an ACME record
// under its own name, which hides this wildcard there, so each solution adds its own as well
new gcp.dns.RecordSet(
  'platform-internal-wildcard',
  {
    project: platformProject.projectId,
    managedZone: internalZone.name,
    name: `*.${internalDomain}.`,
    type: 'A',
    ttl: 300,
    rrdatas: [gatewayAddress.address],
  },
  { provider },
);

/** Everyone in the organization. */
export const organizationMembers = `domain:${organizationDomain}`;

/**
 * Lets a member get past IAP at the hosts the condition matches, like
 * `request.host == "<host>"`; the solution decides the rest. Whoever isn't let past at a host,
 * IAP turns away.
 */
export function allowPastIap(name: string, member: string, title: string, condition: string) {
  new gcp.projects.IAMMember(
    `${name}-iap`,
    {
      project: platformProject.projectId,
      role: 'roles/iap.httpsResourceAccessor',
      member,
      condition: { title, expression: condition },
    },
    { provider, dependsOn: [iapApi] },
  );
}
