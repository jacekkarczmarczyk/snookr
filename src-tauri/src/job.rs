//! A process that ends with this app, however the app ends, together with those it started (npm runs Claude Code through
//! cmd.exe: ending only the first one would leave the other).

use std::process::Child;

#[cfg(windows)]
pub struct Job(std::os::windows::io::OwnedHandle);

#[cfg(windows)]
impl Job {
    /// The job of the process, ended when dropped; none when Windows does not let it
    pub fn of(child: &Child) -> Option<Self> {
        use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
        use windows_sys::Win32::System::JobObjects::{
            AssignProcessToJobObject, CreateJobObjectW, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE, JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JobObjectExtendedLimitInformation,
            SetInformationJobObject,
        };

        // SAFETY: the handle comes from CreateJobObjectW and is owned from then on; the structure is the one the call
        // asks for, with its size; the process handle lives as long as the child
        unsafe {
            let handle = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if handle.is_null() {
                return None;
            }
            let job = Self(OwnedHandle::from_raw_handle(handle));
            let mut limits: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
            limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let size = u32::try_from(size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>()).ok()?;
            let limited = SetInformationJobObject(job.0.as_raw_handle(), JobObjectExtendedLimitInformation, (&raw const limits).cast(), size);
            let assigned = AssignProcessToJobObject(job.0.as_raw_handle(), child.as_raw_handle());
            (limited != 0 && assigned != 0).then_some(job)
        }
    }
}

#[cfg(not(windows))]
pub struct Job;

#[cfg(not(windows))]
impl Job {
    pub fn of(_child: &Child) -> Option<Self> {
        None
    }
}
