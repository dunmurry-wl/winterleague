import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from './App';
import { getLeagueTable, getRounds, getTeamScores } from './api';

vi.mock('./api', () => ({
  getRounds: vi.fn(),
  getLeagueTable: vi.fn(),
  getTeamScores: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  getLeagueTable.mockResolvedValue([{ teamId: 1, teamName: 'Team A', totalPoints: 10 }]);
});

test('renders the league table for the latest round', async () => {
  // Rounds arrive ordered by start date; the last one is the latest
  getRounds.mockResolvedValue([
    { roundId: 5, name: 'Week 1' },
    { roundId: 2, name: 'Week 2' },
  ]);
  render(<App />);

  expect(screen.getByText('League Table')).toBeInTheDocument();
  expect(await screen.findByText('Team A')).toBeInTheDocument();
  await waitFor(() => expect(getLeagueTable).toHaveBeenCalledWith(2));
  expect(screen.getByRole('combobox')).toHaveDisplayValue('Week 2');
});

test('shows a message before any rounds are set up', async () => {
  getRounds.mockResolvedValue([]);
  render(<App />);

  expect(await screen.findByText(/no rounds have been set up/i)).toBeInTheDocument();
  expect(getLeagueTable).not.toHaveBeenCalled();
});

test('shows an error if the database fails to load', async () => {
  getRounds.mockRejectedValue(new Error('404'));
  render(<App />);

  expect(await screen.findByText(/couldn't be loaded/i)).toBeInTheDocument();
});

test('shows selected-round positions alongside overall standings and updates for earlier rounds', async () => {
  getRounds.mockResolvedValue([
    { roundId: 1, name: 'Week 1' },
    { roundId: 2, name: 'Week 2' },
  ]);
  getLeagueTable.mockImplementation(async roundId => roundId === 2 ? [
    { teamId: 1, teamName: 'Team A', totalPoints: 34, roundScore: 90, roundPosition: 2 },
    { teamId: 2, teamName: 'Team B', totalPoints: 32, roundScore: 100, roundPosition: 1 },
    { teamId: 3, teamName: 'Team C', totalPoints: 14, roundScore: 0, roundPosition: null },
  ] : [
    { teamId: 1, teamName: 'Team A', totalPoints: 18, roundScore: 100, roundPosition: 1 },
    { teamId: 2, teamName: 'Team B', totalPoints: 14, roundScore: 80, roundPosition: 3 },
    { teamId: 3, teamName: 'Team C', totalPoints: 14, roundScore: 80, roundPosition: 3 },
  ]);
  getTeamScores.mockResolvedValue([]);
  render(<App />);

  const cells = name => within(screen.getByText(name).closest('tr')).getAllByRole('cell').map(c => c.textContent);
  await screen.findByText('Team A');
  expect(screen.getByRole('columnheader', { name: 'Overall pos' })).toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'Week 2 pos' })).toBeInTheDocument();
  expect(cells('Team A')).toEqual(['1', 'Team A', '2', '90', '34']);
  expect(cells('Team B')).toEqual(['2', 'Team B', '1', '100', '32']);
  expect(cells('Team C')).toEqual(['3', 'Team C', '—', '0', '14']);

  fireEvent.change(screen.getByLabelText('Select Round:'), { target: { value: '1' } });
  await waitFor(() => expect(cells('Team A')).toEqual(['1', 'Team A', '1', '100', '18']));
  expect(screen.getByRole('columnheader', { name: 'Week 1 pos' })).toBeInTheDocument();
  expect(cells('Team B')[2]).toBe('3');
  expect(cells('Team C')[2]).toBe('3');

  fireEvent.click(screen.getByText('Team A'));
  expect(screen.getByText('Weekly Score: 0').closest('td')).toHaveAttribute('colspan', '5');
  await waitFor(() => expect(getTeamScores).toHaveBeenCalledWith(1, 1));
});

test.each([
  ['fifth-best scores', [25], [23], '133 (+25)', '133 (+23)'],
  ['sixth-best scores', [25, 20], [25, 18], '133 (+25, +20)', '133 (+25, +18)'],
  ['missing scores', [0], [], '133 (+0)', '133 (—)'],
  ['negative scores', [-1], [], '133 (-1)', '133 (—)'],
  ['unbroken ties', [25, 20], [25, 20], '133', '133'],
])('shows weekly totals with %s', async (_name, firstScores, secondScores, firstDisplay, secondDisplay) => {
  getRounds.mockResolvedValue([{ roundId: 1, name: 'Week 1' }]);
  getLeagueTable.mockResolvedValue([
    { teamId: 1, teamName: 'Team A', totalPoints: 36, roundScore: 133, countbackScores: firstScores },
    { teamId: 2, teamName: 'Team B', totalPoints: 34, roundScore: 133, countbackScores: secondScores },
    { teamId: 3, teamName: 'Team C', totalPoints: 14, roundScore: 120, countbackScores: [23] },
  ]);
  render(<App />);

  const firstRow = (await screen.findByText('Team A')).closest('tr');
  const secondRow = screen.getByText('Team B').closest('tr');
  expect(screen.getByRole('columnheader', { name: 'Scores' })).toBeInTheDocument();
  expect(within(firstRow).getByRole('cell', { name: firstDisplay })).toBeInTheDocument();
  expect(within(secondRow).getByRole('cell', { name: secondDisplay })).toBeInTheDocument();
  expect(within(firstRow).getByText('36')).toBeInTheDocument();
  expect(screen.getByText('120')).toBeInTheDocument();
  expect(screen.queryByText('120 (+23)')).not.toBeInTheDocument();
});
