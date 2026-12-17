import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { MemoryRouter } from 'react-router-dom';
import FamilyCalendar from './FamilyCalendar';
import { apiService } from '../../services/api';
import patientApi from '../../services/api/patientApi';

vi.mock('../../components', () => ({ PageHeader: () => null }));
vi.mock('../../components/medical/visits/VisitViewModal', () => ({ default: () => null }));
vi.mock('./AppointmentCreateDialog', () => ({ default: () => null }));
vi.mock('../../services/api', () => ({ apiService: { getPatientEncounters: vi.fn() } }));
vi.mock('../../services/api/patientApi', () => ({
  default: { getAccessiblePatients: vi.fn(), switchActivePatient: vi.fn() },
}));
vi.mock('../../hooks/useGlobalData', () => ({
  useCurrentPatient: () => ({ patient: { id: 1 } }),
  useCacheManager: () => ({}),
  usePractitioners: () => ({}),
}));
vi.mock('../../hooks/useDateFormat', () => ({
  useDateFormat: () => ({ formatDate: date => date }),
}));

function showCalendar() {
  render(
    <MemoryRouter>
      <MantineProvider>
        <FamilyCalendar />
      </MantineProvider>
    </MemoryRouter>
  );
}

describe('Family calendar', () => {
  it('keeps successful visits, warns about missing data and recovers on retry', async () => {
    patientApi.getAccessiblePatients.mockResolvedValue({ patients: [{ id: 1, permission_level: 'view' }, { id: 2, permission_level: 'view' }] });
    const visit = { id: 3, date: '2099-01-01', reason: 'Checkup' };
    apiService.getPatientEncounters
      .mockResolvedValueOnce([visit])
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue([]);
    showCalendar();
    expect(await screen.findByText('Checkup')).toBeVisible();
    expect(screen.queryByText('family:calendar.addAppointment')).toBeNull();
    expect(screen.getByRole('alert')).toBeVisible();
    expect(screen.queryByText('family:calendar.noUpcoming')).toBeNull();
    fireEvent.click(screen.getByText('family:calendar.retry'));
    expect(await screen.findByText('family:calendar.noUpcoming')).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('15').closest('button')).toBeEnabled();
  });

  it('reports a failed patient switch and lets the user try again', async () => {
    patientApi.getAccessiblePatients.mockResolvedValue({ patients: [{ id: 2, permission_level: 'edit' }] });
    patientApi.switchActivePatient.mockRejectedValueOnce(new Error('offline'));
    apiService.getPatientEncounters.mockResolvedValue([]);
    showCalendar();
    await screen.findByText('family:calendar.noUpcoming');
    const add = screen.getByText('family:calendar.addAppointment').closest('button');
    fireEvent.click(add);
    expect(await screen.findByText('family:calendar.openFailed')).toBeVisible();
    expect(add).toBeEnabled();
  });
});
