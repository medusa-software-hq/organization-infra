import { organization } from './organization.ts';
import {
  cluster,
  clusterNode,
  gatewayAddress,
  internalZone,
  platformProject,
  sharedGateway,
} from './platform/index.ts';
import './solutions/aiAccess/accessLog.ts';
import './solutions/aiAccess/brokers.ts';
import './solutions/aiAccess/hosting.ts';
import {
  aiAccessProject,
  aiAccessProvisioner,
  aiAccessReader,
  aiAccessStateBucket,
} from './solutions/aiAccess/project.ts';
import './solutions/codefarm/folder.ts';
import {
  codefarmGen2BaseProject,
  codefarmGen2BaseProvisioner,
  codefarmGen2BaseStateBucket,
  codefarmGen2Reader,
} from './solutions/codefarmGen2/base.ts';
import { codefarmGen2ProductionProject } from './solutions/codefarmGen2/environments.ts';
import './solutions/codefarmGen2/hosting.ts';
import {
  codefarmGen3BaseProject,
  codefarmGen3BaseProvisioner,
  codefarmGen3BaseStateBucket,
  codefarmGen3Reader,
} from './solutions/codefarmGen3/base.ts';
import { codefarmGen3ProductionProject } from './solutions/codefarmGen3/environments.ts';
import './solutions/codefarmGen3/hosting.ts';
import {
  commandDeckBaseProject,
  commandDeckBaseProvisioner,
  commandDeckBaseStateBucket,
  commandDeckReader,
} from './solutions/commandDeck/base.ts';
import { commandDeckProductionProject } from './solutions/commandDeck/environments.ts';
import './solutions/commandDeck/hosting.ts';

export const organizationId = organization.orgId;

export const platformProjectId = platformProject.projectId;

export const platform = {
  cluster: { name: cluster.name, location: cluster.location },
  clusterNodeServiceAccount: clusterNode.email,
  gatewayAddress: gatewayAddress.address,
  /** What solutions' HTTPRoutes name as their parent. */
  sharedGateway,
  /** For the NS records that delegate the zone from the organization's domain. */
  internalNameServers: internalZone.nameServers,
};

export const codefarmGen2 = {
  projectIds: {
    production: codefarmGen2ProductionProject.projectId,
    base: codefarmGen2BaseProject.projectId,
  },
  serviceAccounts: {
    baseProvisioner: codefarmGen2BaseProvisioner.email,
    reader: codefarmGen2Reader.email,
  },
  baseStateBucketUrl: codefarmGen2BaseStateBucket.url,
};

export const codefarmGen3 = {
  projectIds: {
    production: codefarmGen3ProductionProject.projectId,
    base: codefarmGen3BaseProject.projectId,
  },
  serviceAccounts: {
    baseProvisioner: codefarmGen3BaseProvisioner.email,
    reader: codefarmGen3Reader.email,
  },
  baseStateBucketUrl: codefarmGen3BaseStateBucket.url,
};

export const commandDeck = {
  projectIds: {
    production: commandDeckProductionProject.projectId,
    base: commandDeckBaseProject.projectId,
  },
  serviceAccounts: {
    baseProvisioner: commandDeckBaseProvisioner.email,
    reader: commandDeckReader.email,
  },
  baseStateBucketUrl: commandDeckBaseStateBucket.url,
};

export const aiAccess = {
  projectId: aiAccessProject.projectId,
  serviceAccounts: {
    provisioner: aiAccessProvisioner.email,
    reader: aiAccessReader.email,
  },
  stateBucketUrl: aiAccessStateBucket.url,
};
