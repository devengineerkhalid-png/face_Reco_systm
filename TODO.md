# Geo-Fencing Implementation Plan

## Tasks
- [ ] Add geo-fencing utility function to calculate distance between coordinates
- [ ] Modify handleAttendanceScan to verify location within geo-fence before allowing attendance
- [ ] Block check-ins/check-outs if outside geo-fence and show appropriate messages
- [ ] Prevent past/future check-ins/check-outs when outside geo-fence
- [ ] Update location prompts to include geo-fencing requirements

## Target Location
- Latitude: 34.056531224922225
- Longitude: 71.56669378657806
- Radius: 5 meters

## Files to Edit
- EmployeeTerminal.tsx
