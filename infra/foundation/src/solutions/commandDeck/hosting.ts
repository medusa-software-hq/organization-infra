import { hostSolution } from '../../platform/hosting.ts';
import { commandDeck, commandDeckReader } from './base.ts';
import { commandDeckProductionDeployer, commandDeckProductionProject } from './environments.ts';

// Served at `<host>.command-deck.internal.medusa.software`, like `app.` and `api.`;
// `command-deck`'s CI deploys into the namespace as the environment's deployer
hostSolution(commandDeck.id, commandDeckReader.email, [
  {
    name: 'production',
    projectId: commandDeckProductionProject.projectId,
    deployer: commandDeckProductionDeployer,
  },
]);
