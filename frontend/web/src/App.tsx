import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface ConflictData {
  id: string;
  name: string;
  encryptedValue: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue: number;
  riskScore: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [conflicts, setConflicts] = useState<ConflictData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingConflict, setCreatingConflict] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newConflictData, setNewConflictData] = useState({ name: "", value: "", description: "" });
  const [selectedConflict, setSelectedConflict] = useState<ConflictData | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;
  const [stats, setStats] = useState({ total: 0, highRisk: 0, verified: 0 });

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized) return;
      try {
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed." 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      }
    };
    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize]);

  useEffect(() => {
    const loadData = async () => {
      try {
        await loadConflicts();
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [isConnected]);

  const loadConflicts = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setConflicts([]);
        return;
      }
      const businessIds = await contract.getAllBusinessIds();
      const conflictsList: ConflictData[] = [];
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          const riskScore = calculateRiskScore(businessData);
          conflictsList.push({
            id: businessId,
            name: businessData.name,
            encryptedValue: businessId,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp),
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0,
            riskScore: riskScore
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      setConflicts(conflictsList);
      updateStats(conflictsList);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data from blockchain" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setConflicts([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const calculateRiskScore = (data: any) => {
    const public1 = Number(data.publicValue1) || 0;
    const public2 = Number(data.publicValue2) || 0;
    return Math.min(100, Math.round((public1 + public2) * 10));
  };

  const updateStats = (list: ConflictData[]) => {
    const total = list.length;
    const highRisk = list.filter(item => item.riskScore > 70).length;
    const verified = list.filter(item => item.isVerified).length;
    setStats({ total, highRisk, verified });
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please connect your wallet" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing..." 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setShowCreateModal(true);
  };

  const createConflict = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized." 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setCreatingConflict(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating with FHE..." });
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      const conflictValue = parseInt(newConflictData.value) || 0;
      const businessId = `conflict-${Date.now()}`;
      const encryptedResult = await encrypt(await contract.getAddress(), address, conflictValue);
      const tx = await contract.createBusinessData(
        businessId,
        newConflictData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        Math.floor(Math.random() * 100),
        Math.floor(Math.random() * 100),
        newConflictData.description
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for transaction..." });
      await tx.wait();
      setTransactionStatus({ visible: true, status: "success", message: "Conflict created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      await loadConflicts();
      setShowCreateModal(false);
      setNewConflictData({ name: "", value: "", description: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingConflict(false); 
    }
  };

  const handleDecryptClick = async (businessId: string) => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized." 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    return await decryptData(businessId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return storedValue;
      }
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      const result = await verifyDecryption(
        [encryptedValueHandle],
        await contractRead.getAddress(),
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      await loadConflicts();
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      return Number(clearValue);
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data is already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        await loadConflicts();
        return null;
      }
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed: " + (e.message || "Unknown error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
  };

  const handleIsAvailable = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) throw new Error("No contract");
      const result = await contract.isAvailable();
      if (result) {
        setTransactionStatus({ visible: true, status: "success", message: "Contract is available" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
    } catch (e) {
      setTransactionStatus({ visible: true, status: "error", message: "Contract not available" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const filteredConflicts = conflicts.filter(conflict => 
    conflict.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
    conflict.description.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const paginatedConflicts = filteredConflicts.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const totalPages = Math.ceil(filteredConflicts.length / itemsPerPage);

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading Conflict Detection...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>DAO Conflict Detection</h1>
          <p>FHE Privacy Audit System</p>
        </div>
        <div className="header-actions">
          <button onClick={handleIsAvailable} className="availability-btn">Check Contract</button>
          <button onClick={handleCreateClick} className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}>+ New Detection</button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>

      <div className="main-content">
        <div className="dashboard-cards">
          <div className="stat-card">
            <h3>Total Conflicts</h3>
            <div className="stat-value">{stats.total}</div>
            <div className="stat-trend">FHE Protected</div>
          </div>
          <div className="stat-card">
            <h3>High Risk</h3>
            <div className="stat-value red">{stats.highRisk}</div>
            <div className="stat-trend">Require Action</div>
          </div>
          <div className="stat-card">
            <h3>Verified</h3>
            <div className="stat-value">{stats.verified}</div>
            <div className="stat-trend">On-chain</div>
          </div>
        </div>

        <div className="chart-container">
          <h3>Risk Distribution</h3>
          <div className="risk-chart">
            {conflicts.slice(0, 5).map((conflict, index) => (
              <div key={index} className="chart-bar">
                <div className="bar-label">{conflict.name.substring(0, 10)}</div>
                <div className="bar-track">
                  <div className="bar-fill" style={{ width: `${conflict.riskScore}%` }}></div>
                </div>
                <div className="bar-value">{conflict.riskScore}%</div>
              </div>
            ))}
          </div>
        </div>

        <div className="search-section">
          <input 
            type="text" 
            placeholder="Search conflicts..." 
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="search-input"
          />
          <button onClick={loadConflicts} className="refresh-btn" disabled={isRefreshing}>
            {isRefreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        <div className="conflicts-list">
          <div className="list-header">
            <h2>Detected Conflicts</h2>
            <div className="pagination">
              <button onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))} disabled={currentPage === 1}>Prev</button>
              <span>Page {currentPage} of {totalPages}</span>
              <button onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))} disabled={currentPage === totalPages}>Next</button>
            </div>
          </div>
          {paginatedConflicts.length === 0 ? (
            <div className="no-data">
              <p>No conflicts detected</p>
              <button onClick={handleCreateClick} className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}>
                {!isConnected ? "Connect Wallet to Create" : "Create First Detection"}
              </button>
            </div>
          ) : (
            paginatedConflicts.map((conflict, index) => (
              <div className="conflict-card" key={index} onClick={() => setSelectedConflict(conflict)}>
                <div className="card-header">
                  <div className="conflict-name">{conflict.name}</div>
                  <div className={`risk-badge ${conflict.riskScore > 70 ? 'high' : conflict.riskScore > 40 ? 'medium' : 'low'}`}>
                    Risk: {conflict.riskScore}%
                  </div>
                </div>
                <div className="card-body">
                  <div className="conflict-description">{conflict.description}</div>
                  <div className="card-meta">
                    <span>Public Score: {conflict.publicValue1}</span>
                    <span>Created: {new Date(conflict.timestamp * 1000).toLocaleDateString()}</span>
                  </div>
                </div>
                <div className="card-footer">
                  <div className="creator">Creator: {conflict.creator.substring(0, 6)}...{conflict.creator.substring(38)}</div>
                  <div className="verification-status">
                    {conflict.isVerified ? (
                      <span className="verified">✅ Verified</span>
                    ) : (
                      <span className="unverified">🔒 Encrypted</span>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-modal">
            <div className="modal-header">
              <h2>New Conflict Detection</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label>Conflict Name</label>
                <input 
                  type="text" 
                  value={newConflictData.name} 
                  onChange={(e) => setNewConflictData({...newConflictData, name: e.target.value})} 
                  placeholder="Enter conflict name..."
                />
              </div>
              <div className="form-group">
                <label>Encrypted Value (Integer)</label>
                <input 
                  type="number" 
                  value={newConflictData.value} 
                  onChange={(e) => setNewConflictData({...newConflictData, value: e.target.value})} 
                  placeholder="Enter integer value..."
                />
                <div className="hint">FHE Encrypted Integer</div>
              </div>
              <div className="form-group">
                <label>Description</label>
                <input 
                  type="text" 
                  value={newConflictData.description} 
                  onChange={(e) => setNewConflictData({...newConflictData, description: e.target.value})} 
                  placeholder="Enter description..."
                />
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={createConflict} 
                disabled={creatingConflict || isEncrypting || !newConflictData.name || !newConflictData.value} 
                className="submit-btn"
              >
                {creatingConflict || isEncrypting ? "Encrypting..." : "Create Detection"}
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedConflict && (
        <div className="modal-overlay">
          <div className="detail-modal">
            <div className="modal-header">
              <h2>Conflict Details</h2>
              <button onClick={() => setSelectedConflict(null)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="detail-row">
                <span>Name:</span>
                <strong>{selectedConflict.name}</strong>
              </div>
              <div className="detail-row">
                <span>Description:</span>
                <strong>{selectedConflict.description}</strong>
              </div>
              <div className="detail-row">
                <span>Creator:</span>
                <strong>{selectedConflict.creator}</strong>
              </div>
              <div className="detail-row">
                <span>Public Value 1:</span>
                <strong>{selectedConflict.publicValue1}</strong>
              </div>
              <div className="detail-row">
                <span>Public Value 2:</span>
                <strong>{selectedConflict.publicValue2}</strong>
              </div>
              <div className="detail-row">
                <span>Risk Score:</span>
                <strong className={`risk-score ${selectedConflict.riskScore > 70 ? 'high' : selectedConflict.riskScore > 40 ? 'medium' : 'low'}`}>
                  {selectedConflict.riskScore}%
                </strong>
              </div>
              <div className="detail-row">
                <span>Encrypted Value:</span>
                <strong>
                  {selectedConflict.isVerified ? 
                    `${selectedConflict.decryptedValue} (Verified)` : 
                    "🔒 FHE Encrypted"
                  }
                </strong>
              </div>
              <div className="action-section">
                {!selectedConflict.isVerified && isConnected && isInitialized && (
                  <button 
                    onClick={() => handleDecryptClick(selectedConflict.id)} 
                    disabled={fheIsDecrypting}
                    className="decrypt-btn"
                  >
                    {fheIsDecrypting ? "Decrypting..." : "🔓 Decrypt & Verify"}
                  </button>
                )}
                {selectedConflict.isVerified && (
                  <div className="verified-badge">✅ On-chain Verified</div>
                )}
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setSelectedConflict(null)} className="close-btn">Close</button>
            </div>
          </div>
        </div>
      )}

      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;