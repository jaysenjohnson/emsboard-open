-- Removes the old Employees list and the old FTO supervisor tracker (classic app only).
-- Run AFTER remove_employees_fto_sup.py and after a backup. Safe to run more than once.
DROP TABLE IF EXISTS public.employee_certs;
DROP TABLE IF EXISTS public.employees;
DROP TABLE IF EXISTS public.fto_supervisor_trainees;
DROP TABLE IF EXISTS public.fto_supervisor_notes;
DROP TABLE IF EXISTS public.fto_supervisor_deleted;
DELETE FROM public.app_counters WHERE name = 'nextEmployeeId';
