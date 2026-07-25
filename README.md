# Home SOC Lab: Building a SIEM with Wazuh on VMware

A hands-on project documenting the end-to-end process of building a virtualized security lab and deploying an open-source SIEM (Wazuh) to monitor an endpoint. This repo focuses as much on the **troubleshooting and root-cause analysis** required to get a production-style deployment working as it does on the setup steps themselves — because that diagnostic process is the real-world skill a SOC role demands.

## Table of Contents
- [Objective](#objective)
- [Lab Architecture](#lab-architecture)
- [Tools & Technologies](#tools--technologies)
- [Setup Process](#setup-process)
- [Issues Encountered & Resolutions](#issues-encountered--resolutions)
- [Results](#results)
- [Skills Demonstrated](#skills-demonstrated)
- [Future Work](#future-work)
- [References](#references)

---

## Objective

Build a self-contained, virtualized lab environment to:
1. Deploy a fully functioning SIEM (Wazuh) from scratch
2. Enroll an endpoint as a monitored agent
3. Generate, investigate, and understand real security alerts
4. Practice the kind of Linux system administration and troubleshooting a SOC analyst needs when a monitoring stack breaks in production

---

## Lab Architecture

| Component | Role | OS | Specs |
|---|---|---|---|
| **Wazuh Server VM** | SIEM server — hosts the Wazuh indexer, manager, and dashboard (all-in-one deployment) | Ubuntu 24.04/26.04 LTS | 6 GB RAM, 2 vCPU, 50 GB disk |
| **Agent VM** | Monitored endpoint | Ubuntu (Server, headless) | 2 GB RAM, 1-2 vCPU, 20 GB disk |
| **Hypervisor** | Runs both VMs | VMware Workstation Pro 17 | Host machine |

Both VMs run on a bridged (or NAT) network so the agent can reach the Wazuh manager's API and communication ports.

```
┌─────────────────────────┐         ┌──────────────────────────┐
│   Agent VM (Ubuntu)      │ ──────▶ │   Wazuh Server VM         │
│   - wazuh-agent           │ logs   │   - Wazuh Indexer         │
│   - generates security    │ ──────▶│   - Wazuh Manager (API)   │
│     events                │        │   - Wazuh Dashboard       │
└─────────────────────────┘         └──────────────────────────┘
                                              │
                                     Browser: https://<server-ip>
```

---

## Tools & Technologies

- **VMware Workstation Pro** — virtualization platform
- **Ubuntu Server/Desktop** — guest OS for both server and agent
- **Wazuh 4.14** — open-source SIEM/XDR platform (indexer, manager, dashboard)
- **Linux CLI** — `systemctl`, `dpkg`, `apt`, `lvm`, `journalctl`, `ss`
- **LVM (Logical Volume Management)** — disk resizing
- **OpenSearch** (underlying the Wazuh indexer)

---

## Setup Process

### 1. Hypervisor & Base VM
- Installed VMware Workstation Pro (free for personal use)
- Created a baseline VM and initially deployed **Parrot OS** for general cybersecurity tooling familiarity

### 2. Wazuh Server VM
- Provisioned a dedicated Ubuntu VM specifically for the Wazuh server, since Wazuh's installer targets Ubuntu/RHEL/CentOS — not Parrot OS
- Initial disk allocation: 50 GB, dynamically expanding
- Installed the Ubuntu Server (headless) image via VMware's Easy Install, then layered a GUI on top:
  ```bash
  sudo apt update
  sudo apt install ubuntu-desktop -y
  sudo apt install open-vm-tools-desktop -y
  sudo reboot
  ```

### 3. Wazuh All-in-One Installation
Installed the indexer, manager, and dashboard on a single host using Wazuh's official installation assistant:
```bash
curl -sO https://packages.wazuh.com/4.14/wazuh-install.sh
sudo bash ./wazuh-install.sh -a
```
On completion, the installer outputs the dashboard URL and generated `admin` credentials.

### 4. Agent VM & Enrollment
- Provisioned a second, lighter-weight Ubuntu VM to act as a monitored endpoint
- Used the Wazuh dashboard's **"Deploy new agent"** wizard, which auto-generates the enrollment command with the correct manager IP and agent name pre-filled:
  ```bash
  wget https://packages.wazuh.com/4.x/apt/pool/main/w/wazuh-agent/wazuh-agent_4.14.6-1_amd64.deb \
    && sudo WAZUH_MANAGER='<server-ip>' WAZUH_AGENT_NAME='<agent-name>' dpkg -i ./wazuh-agent_4.14.6-1_amd64.deb
  ```
- Started and enabled the agent service:
  ```bash
  sudo systemctl daemon-reload
  sudo systemctl enable wazuh-agent
  sudo systemctl start wazuh-agent
  ```
- Confirmed the agent appeared as **Active** in the dashboard's Endpoints view

---

## Issues Encountered & Resolutions

This section is the core of the project — each issue below was diagnosed from raw system output, not guessed at.

### Issue 1 — Wazuh installer rejected the VM for insufficient hardware
**Symptom:**
```
ERROR: Your system does not meet the recommended minimum hardware requirements of 4Gb of RAM and 2 CPU cores.
```
**Root cause:** VM was originally provisioned below Wazuh's minimum spec.
**Resolution:** Increased VM allocation via VMware settings to 4 GB RAM / 2 vCPU (later increased further to 6 GB for headroom), and confirmed with `free -h` / `nproc` inside the guest before retrying.

### Issue 2 — Wazuh indexer failed with disk full at 100%
**Symptom:** VMware desktop notification — *"Low Disk Space on Filesystem root — 0 bytes remaining."* `df -h` confirmed the root filesystem was 100% full at only 24 GB, despite a 50 GB virtual disk being assigned to the VM.
**Root cause:** Ubuntu's installer used LVM and only allocated part of the physical disk to the root logical volume — the remaining ~26 GB sat unpartitioned and unused.
**Resolution:** Extended the logical volume to consume all free space, then resized the filesystem to match:
```bash
sudo lvextend -l +100%FREE /dev/mapper/ubuntu--vg-ubuntu--lv
sudo resize2fs /dev/mapper/ubuntu--vg-ubuntu--lv
```
Verified with `df -h /` — root went from 24 GB (100% used) to 48 GB (53% used).

### Issue 3 — Reinstall blocked by stale port bindings
**Symptom:**
```
ERROR: Port 9200 is being used by another process.
ERROR: Port 9300 is being used by another process.
ERROR: Port 1515 is being used by another process.
ERROR: Port 55000 is being used by another process.
```
**Root cause:** An earlier install attempt (which failed mid-way due to the disk-full issue above) left orphaned processes bound to Wazuh's required ports, even though the packages were never fully installed.
**Resolution:** Rebooted the VM to force termination of the orphaned processes, then confirmed the ports were clear with `sudo ss -tulpn | grep -E '9200|9300|1515|55000'` before retrying the install.

### Issue 4 — Corrupted package database (dpkg) from the disk-full event
**Symptom:**
```
E: dpkg was interrupted, you must manually run 'sudo dpkg --configure -a' to correct the problem.
```
Subsequent attempts to remove or reinstall Wazuh packages failed with errors like *"the package wazuh-dashboard needs to be reinstalled, but I can't find an archive for it"* and pre/post-removal (`prerm`/`postrm`) maintainer scripts failing with non-zero exit codes.
**Root cause:** The disk running out of space mid-transaction left `dpkg`'s package database in an inconsistent state, with some packages referencing `.deb` archives that no longer existed on disk.
**Resolution:** Methodically unwound the broken state:
```bash
# Remove broken maintainer scripts that were throwing errors on every attempt
sudo rm -f /var/lib/dpkg/info/wazuh-manager.prerm
sudo rm -f /var/lib/dpkg/info/wazuh-manager.postrm

# Force-purge the affected packages
sudo dpkg --purge --force-remove-reinstreq wazuh-manager
sudo dpkg --purge wazuh-indexer

# Clean up leftover config/data directories
sudo rm -rf /var/ossec /var/lib/wazuh-indexer /etc/wazuh-indexer \
            /var/lib/wazuh-dashboard /etc/wazuh-dashboard /etc/filebeat /var/lib/filebeat

# Verify dpkg is fully healthy again
sudo dpkg --configure -a
sudo apt --fix-broken install -y
dpkg -l | grep wazuh   # should return nothing
```
Once confirmed clean, `sudo apt update` followed by a fresh `wazuh-install.sh -a -o` completed successfully end-to-end.

### Issue 5 — Wazuh manager failed to start after a VM reboot
**Symptom:** Dashboard health check showed *"[API connection] No API available to connect."* `systemctl status wazuh-manager` showed:
```
Active: failed (Result: exit-code)
Process: ExecStart=/usr/bin/env /var/ossec/bin/wazuh-control start (code=exited, status=1/FAILURE)
```
with the underlying log noting `wazuh-apid did not start correctly`.
**Root cause:** The Wazuh manager's internal API sub-process failed on a cold boot — a known timing/race issue where the API attempts to start before dependent services are fully ready.
**Resolution:** Diagnosed via `sudo tail -50 /var/ossec/logs/api.log` and confirmed port 55000 was clear of stale bindings with `sudo ss -tulpn | grep 55000`. Restarted the manager service manually, which brought the API up cleanly. Added a systemd override to make the service self-heal on future boots:
```bash
sudo systemctl edit wazuh-manager
```
```ini
[Service]
Restart=on-failure
RestartSec=10
```

### Issue 6 — Black screen on VM resume
**Symptom:** The Ubuntu desktop VM would consistently show a black screen when resuming from a suspended state, requiring a hard reset to recover.
**Root cause:** A known interaction between GNOME's display/power management and VMware's virtual display adapter when resuming from suspend rather than a full shutdown.
**Resolution:** Disabled GNOME automatic screen blanking and screen lock (Settings → Power / Screen Lock), and switched to always fully shutting down (`sudo shutdown now`) and rebooting the VM rather than using VMware's pause/suspend control.

---

## Results

- Wazuh dashboard fully operational at `https://<server-ip>`
- One agent enrolled and reporting as **Active**
- Real alert data flowing within the first 24 hours: 0 critical, 0 high, 85 medium, 36 low severity alerts generated purely from normal endpoint activity
- Verified File Integrity Monitoring, Vulnerability Detection, and Configuration Assessment modules are available and populated with agent data

*(Screenshots of the dashboard, agent enrollment, and terminal troubleshooting sessions can be added here.)*

---

## Skills Demonstrated

| Skill Area | Applied In This Project |
|---|---|
| **SIEM Deployment & Administration** | Full Wazuh install (indexer/manager/dashboard), agent enrollment, health checks |
| **Linux System Administration** | Package management (`apt`/`dpkg`), service management (`systemctl`), disk/LVM management |
| **Root-Cause Troubleshooting** | Diagnosed 6 distinct failure modes from raw logs (`journalctl`, `api.log`, `wazuh-install.log`) rather than guessing |
| **Log Analysis** | Read and interpreted systemd, dpkg, and application-level logs to pinpoint exact failure points |
| **Networking Fundamentals** | Configured bridged networking between VMs, diagnosed port-binding conflicts |
| **Documentation** | Recorded the full process, including failures, for reproducibility and knowledge-sharing |

---

## Future Work

- [ ] Enroll a Windows endpoint as a second agent
- [ ] Integrate VirusTotal for automated malware detection on file changes
- [ ] Write custom detection rules for specific attack patterns (e.g., brute-force, privilege escalation)
- [ ] Simulate an attack (e.g., via a Kali/Parrot OS VM) and perform full incident investigation using the dashboard
- [ ] Map generated alerts to MITRE ATT&CK techniques

---

## References
- [Wazuh Documentation](https://documentation.wazuh.com/current/index.html)
- [Wazuh Quickstart Guide](https://documentation.wazuh.com/current/quickstart.html)
- [VMware Workstation Pro](https://www.vmware.com/products/workstation-pro.html)
